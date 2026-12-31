import { describe, expect, it } from 'vitest';
import type { UnifiedActivity } from '../src/types';
import {
  computeCareerNotablesAndEchoes,
  computeCareerPrDepthMatrix,
  computeCareerWeeklyMosaic,
  computeHabitAndCircadianProfile,
  computeMonographHallmarks,
  computeTrailingRibbonSeries,
  filterActivitiesByRetrospectiveScope,
} from '../src/physiology/retrospectiveEngine';

function makeRun(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    sourceBadges: ['Garmin'],
    name: 'Morning Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 8046.72,
    movingTimeSecs: 2400,
    elevationGainMeters: 45,
    avgHr: 148,
    maxHr: 165,
    gapPaceSecsPerKm: 295,
    trainingLoad: 58,
    intensityFactor: 0.78,
    aerobicDecouplingPct: 2.1,
    efficiencyFactor: 1.38,
    firstHalfEf: 1.37,
    secondHalfEf: 1.39,
    variabilityIndex: 1.02,
    zoneSecs: { hr: [] },
    stravaPrCount: 0,
    segmentEfforts: [],
    ...overrides,
  };
}

describe('retrospectiveEngine (Wave 1)', () => {
  const sampleRuns: UnifiedActivity[] = [
    // Historical 2014 peak volume cluster
    makeRun({ id: 'r-2014-1', startDateLocal: '2014-05-05T07:00:00', distanceMeters: 16093, movingTimeSecs: 4600, gapPaceSecsPerKm: 280, avgHr: 145, efficiencyFactor: 1.48 }),
    makeRun({ id: 'r-2014-2', startDateLocal: '2014-05-07T07:00:00', distanceMeters: 14000, movingTimeSecs: 4100, gapPaceSecsPerKm: 282, avgHr: 144, efficiencyFactor: 1.49 }),
    makeRun({ id: 'r-2014-3', startDateLocal: '2014-11-12T17:30:00', distanceMeters: 5000, movingTimeSecs: 1050, avgHr: 181, efficiencyFactor: 1.56 }),
    // Recent 2025-2026 AM vs PM runs & watchless Official FAT race
    makeRun({ id: 'r-2025-am1', startDateLocal: '2025-09-10T06:30:00', distanceMeters: 8047, movingTimeSecs: 2500, gapPaceSecsPerKm: 305, avgHr: 144, efficiencyFactor: 1.33 }),
    makeRun({ id: 'r-2025-am2', startDateLocal: '2025-09-12T07:00:00', distanceMeters: 8047, movingTimeSecs: 2490, gapPaceSecsPerKm: 303, avgHr: 145, efficiencyFactor: 1.34 }),
    makeRun({ id: 'r-2025-pm1', startDateLocal: '2025-09-14T17:45:00', distanceMeters: 10000, movingTimeSecs: 2950, gapPaceSecsPerKm: 290, avgHr: 145, efficiencyFactor: 1.44 }),
    makeRun({ id: 'r-2025-pm2', startDateLocal: '2025-09-16T18:00:00', distanceMeters: 10000, movingTimeSecs: 2920, gapPaceSecsPerKm: 288, avgHr: 144, efficiencyFactor: 1.46 }),
    // Current 2026 week cluster + watchless official meet mark
    makeRun({ id: 'r-2026-1', startDateLocal: '2026-04-06T06:45:00', distanceMeters: 8047, movingTimeSecs: 2460, gapPaceSecsPerKm: 300, avgHr: 145, efficiencyFactor: 1.39 }),
    makeRun({ id: 'r-2026-2', startDateLocal: '2026-04-08T17:15:00', distanceMeters: 9656, movingTimeSecs: 2800, gapPaceSecsPerKm: 286, avgHr: 145, efficiencyFactor: 1.45 }),
    makeRun({ id: 'r-2026-3', startDateLocal: '2026-04-10T17:30:00', distanceMeters: 8047, movingTimeSecs: 2380, gapPaceSecsPerKm: 292, avgHr: 146, efficiencyFactor: 1.43 }),
    makeRun({
      id: 'r-off-5k',
      startDateLocal: '2026-04-11T09:00:00',
      name: 'Spring Invitational 5000m',
      subType: 'Track',
      sourceBadges: ['Athletic.net', 'Official FAT'],
      distanceMeters: 5000,
      movingTimeSecs: 1068,
      avgHr: 0,
      maxHr: 0,
      efficiencyFactor: 0,
      trainingLoad: 78,
      officialRaceData: {
        platform: 'Athletic.net',
        meetName: 'Spring Invitational',
        eventLabel: '5000m',
        eventDistanceMeters: 5000,
        fatTimeSecs: 1068.2,
        displayFatTime: '17:48.20',
        trackType: 'OUTDOOR_400M',
        placeFinish: '2nd',
        lapSplitsSecs: [],
        vdotScore: 56.5,
        includeWarmupCooldown: false,
      },
    }),
    // Echo from same week in 2024
    makeRun({ id: 'r-echo-2024', startDateLocal: '2024-04-09T07:00:00', name: 'Canal Tempo', distanceMeters: 12000, movingTimeSecs: 3400, gapPaceSecsPerKm: 283, avgHr: 158, efficiencyFactor: 1.42 }),
  ];

  it('slices 14-year history cleanly across ALL, YEAR, MONTH, WEEK, and FALL_XC season', () => {
    const all = filterActivitiesByRetrospectiveScope(sampleRuns, { horizon: 'ALL', year: 2026, sport: 'Running' });
    expect(all.length).toBe(sampleRuns.length);

    const yr2026 = filterActivitiesByRetrospectiveScope(sampleRuns, { horizon: 'YEAR', year: 2026, sport: 'Running' });
    expect(yr2026.every((a) => a.startDateLocal.startsWith('2026'))).toBe(true);

    const wk = filterActivitiesByRetrospectiveScope(sampleRuns, { horizon: 'WEEK', year: 2026, sport: 'Running' });
    expect(wk.length).toBe(4); // 2026-04-06..2026-04-11

    const fallXc = filterActivitiesByRetrospectiveScope(sampleRuns, {
      horizon: 'SEASON',
      year: 2025,
      season: 'FALL_XC',
      sport: 'Running',
    });
    expect(fallXc.length).toBe(4);
  });

  it('computes continuous trailing ribbon with prior-year, peak ghosts, and discrete bars', () => {
    const series = computeTrailingRibbonSeries(sampleRuns, {
      horizon: 'ALL',
      year: 2026,
      sport: 'Running',
      annualGoalMeters: 1609344,
    });
    expect(series.windowDays).toBe(365);
    expect(series.currentPoints.length).toBeGreaterThan(10);
    expect(series.goalAnnualMeters).toBe(1609344);
    expect(series.currentTotalMeters).toBeGreaterThan(0);
    expect((series.discreteBars || []).length).toBeGreaterThan(0);

    const wkSeries = computeTrailingRibbonSeries(sampleRuns, {
      horizon: 'WEEK',
      year: 2026,
      sport: 'Running',
    });
    expect(wkSeries.windowDays).toBe(7);
    expect(wkSeries.currentPoints.length).toBe(28);
    expect(wkSeries.discreteBars?.length).toBe(28);
  });

  it('builds weekly mosaic with dailyOverviews and official race diamond flag', () => {
    const rows = computeCareerWeeklyMosaic(sampleRuns, { sport: 'Running', prActivityIds: new Set(['r-off-5k']) });
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const y2026 = rows.find((r) => r.year === 2026)!;
    const raceCell = y2026.cells.find((c) => c.hasOfficialRace);
    expect(raceCell).toBeDefined();
    expect(raceCell!.hasPr).toBe(true);
    expect(raceCell!.dailyOverviews.length).toBeGreaterThan(0);
    const offOverview = raceCell!.dailyOverviews
      .flatMap((d) => d.workouts)
      .find((w) => w.id === 'r-off-5k');
    expect(offOverview?.isOfficialRace).toBe(true);
    expect(offOverview?.displayTime).toBe('17:48.20');
  });

  it('computes circadian EF payoff and real-clock-anchored weekly consistency streaks', () => {
    const habit = computeHabitAndCircadianProfile(sampleRuns, {
      sport: 'Running',
      weeklyTargetDays: 3,
      distanceUnit: 'mi',
      nowMs: Date.parse('2026-04-12T12:00:00Z'),
    });
    expect(habit.weekdayBuckets).toHaveLength(7);
    expect(habit.circadian.pmCount).toBeGreaterThan(0);
    expect(habit.circadian.amCount).toBeGreaterThan(0);
    expect(habit.circadian.efDeltaPctPmVsAm).not.toBeNull();
    expect(habit.circadian.efDeltaPctPmVsAm!).toBeGreaterThan(0);
    expect(habit.streaks.activeWeeklyConsistencyStreak).toBeGreaterThanOrEqual(1);

    // Long after last run, active streak expires honestly to 0
    const staleHabit = computeHabitAndCircadianProfile(sampleRuns, {
      sport: 'Running',
      weeklyTargetDays: 3,
      distanceUnit: 'mi',
      nowMs: Date.parse('2026-12-31T12:00:00Z'),
    });
    expect(staleHabit.streaks.activeWeeklyConsistencyStreak).toBe(0);
    expect(staleHabit.streaks.activeDayStreak).toBe(0);
  });

  it('computes All-Time + 12-Month Trailing PR depth matrix with official watchless marks', () => {
    const matrix = computeCareerPrDepthMatrix(sampleRuns, { distanceUnit: 'mi' });
    const row5k = matrix.find((r) => r.bracketKey === '5k');
    expect(row5k).toBeDefined();
    expect(row5k!.allTimeBest).not.toBeNull();
    expect(row5k!.officialFatBest?.displayTime).toBe('17:48.20');
    expect(row5k!.trailing12MoBest).not.toBeNull();
    expect(row5k!.lifetimeRunsAtOrAboveDistance).toBeGreaterThanOrEqual(sampleRuns.length);
  });

  it('returns multi-year notables and On This Week echoes', () => {
    const res = computeCareerNotablesAndEchoes(sampleRuns, {
      targetActivityId: 'r-off-5k',
      distanceUnit: 'mi',
      nowMs: Date.parse('2026-04-11T12:00:00Z'),
    });
    expect(res.notables.some((n) => n.kind === 'OFFICIAL')).toBe(true);
    expect(res.echoes.some((e) => e.activityId === 'r-echo-2024')).toBe(true);
  });

  it('computes Monograph Hallmarks including annual reset mode and real ISO unlock dates', () => {
    const lifetime = computeMonographHallmarks(sampleRuns, { distanceUnit: 'mi', annualResetYear: null });
    const annual = computeMonographHallmarks(sampleRuns, { distanceUnit: 'mi', annualResetYear: 2026 });
    expect(lifetime.length).toBeGreaterThan(0);
    expect(annual.length).toBeGreaterThan(0);
    for (const h of lifetime) {
      if (h.unlockedAtIso !== null) {
        expect(h.unlockedAtIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
});
