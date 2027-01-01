import { describe, expect, it } from 'vitest';
import {
  computeCareerPrDepthMatrix,
  computeHabitAndCircadianProfile,
  computeTrailingRibbonSeries,
  filterActivitiesByRetrospectiveScope,
} from '../src/physiology/retrospectiveEngine';
import type { UnifiedActivity } from '../src/types';

function makeRun(id: string, date: string, distanceMeters: number, movingTimeSecs: number, excluded = false): UnifiedActivity {
  return {
    id,
    name: `Run ${id}`,
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    startDateLocal: `${date}T07:00:00`,
    distanceMeters,
    movingTimeSecs,
    elapsedTimeSecs: movingTimeSecs,
    elevationGainMeters: 40,
    avgHr: 152,
    maxHr: 170,
    avgPaceSecsPerKm: movingTimeSecs / (distanceMeters / 1000),
    trainingLoad: 60,
    aerobicDecouplingPct: 2.1,
    efficiencyFactor: 1.35,
    firstHalfEf: 1.36,
    secondHalfEf: 1.34,
    intensityFactor: 0.8,
    zoneSecs: { hr: [0, 0, 0, 0, 0, 0] },
    sourceBadges: ['Garmin'],
    quickLog: excluded
      ? {
          rpe: 3,
          feelRating: 'NORMAL',
          loggedAt: `${date}T08:00:00Z`,
          excludeFromMetrics: true,
          excludeReason: 'Bad GPS spike',
        }
      : undefined,
  } as unknown as UnifiedActivity;
}

describe('Forgiving excludeFromMetrics flag', () => {
  const activities = [
    makeRun('good-1', '2026-06-01', 10000, 2600, false),
    makeRun('good-2', '2026-06-05', 5000, 1250, false),
    // Unrealistic GPS glitch run marked excluded
    makeRun('bad-gps', '2026-06-07', 5000, 820, true),
  ];

  it('excludes flagged workouts from retrospective scope filtering', () => {
    const scoped = filterActivitiesByRetrospectiveScope(activities, {
      horizon: 'YEAR',
      year: 2026,
      sport: 'Running',
    });
    expect(scoped.map((a) => a.id)).toEqual(['good-1', 'good-2']);
  });

  it('excludes flagged workouts from PR matrix calculations', () => {
    const rows = computeCareerPrDepthMatrix(activities, { distanceUnit: 'mi' });
    const row5k = rows.find((r) => r.label === '5K');
    expect(row5k?.allTimeBest?.activityId).toBe('good-2');
    expect(row5k?.allTimeBest?.timeSecs).toBeGreaterThanOrEqual(1200);
  });

  it('excludes flagged workouts from trailing ribbon volume and habit counts', () => {
    const series = computeTrailingRibbonSeries(activities, {
      horizon: 'MONTH',
      year: 2026,
      monthIndex: 5,
      sport: 'Running',
    });
    const lastPt = series.currentPoints[series.currentPoints.length - 1];
    expect(lastPt.valueMeters).toBe(15000);

    const habit = computeHabitAndCircadianProfile(activities, { sport: 'Running' });
    const totalCount = habit.weekdayBuckets.reduce((sum, b) => sum + b.count, 0);
    expect(totalCount).toBe(2);
  });
});
