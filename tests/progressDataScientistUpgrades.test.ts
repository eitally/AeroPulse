import { describe, expect, it } from 'vitest';
import type { AthleteGearItem, UnifiedActivity, UnifiedWellnessDay } from '../src/types';
import { computeCareerPrDepthMatrix } from '../src/physiology/retrospectiveEngine';
import { computeAthleteWmaAndPeers, computeWmaAgeGrade } from '../src/physiology/wmaAgeGradingEngine';
import { mergeExternalGearWithLocal } from '../src/utils/gearClosetUtils';
import { computeAthleteRacePredictions } from '../src/physiology/athleteRacePredictorEngine';
import { computeActivityCohortClusters } from '../src/physiology/retrospectiveCohortsEngine';

function mkRun(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    name: 'Steady Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 10000,
    movingTimeSecs: 2700,
    elapsedTimeSecs: 2700,
    elevationGainMeters: 40,
    avgPaceSecsPerKm: 270,
    gapPaceSecsPerKm: 268,
    avgHr: 148,
    maxHr: 165,
    trainingLoad: 60,
    aerobicDecouplingPct: 2.2,
    efficiencyFactor: 1.48,
    firstHalfEf: 1.49,
    secondHalfEf: 1.47,
    zoneSecs: { hr: [300, 1800, 500, 100, 0, 0, 0] },
    segmentEfforts: [],
    stravaPrCount: 0,
    sourceBadges: ['Garmin'],
    ...overrides,
  } as UnifiedActivity;
}

describe('Progress Data Scientist & Designer Upgrades', () => {
  it('supports 13+ distances (400m..100mi) with both All-Time and YTD WMA PRs', () => {
    const ultraWma = computeWmaAgeGrade({ distanceMeters: 160934.4, timeSecs: 64800, age: 38, sex: 'M' });
    expect(ultraWma.pct).toBeGreaterThan(40);
    expect(ultraWma.pct).toBeLessThan(95);

    const acts: UnifiedActivity[] = [
      mkRun({ id: 'old-400', startDateLocal: '2025-05-01T08:00:00', distanceMeters: 400, movingTimeSecs: 59, name: '400m TT' }),
      mkRun({ id: 'old-50k', startDateLocal: '2025-09-10T06:00:00', distanceMeters: 50000, movingTimeSecs: 16800, name: 'Trail 50K' }),
      mkRun({ id: 'ytd-5k', startDateLocal: '2026-06-15T07:30:00', distanceMeters: 5000, movingTimeSecs: 1190, name: 'Summer 5K' }),
      mkRun({ id: 'old-5k', startDateLocal: '2025-06-15T07:30:00', distanceMeters: 5000, movingTimeSecs: 1110, name: '2025 5K PR' }),
    ];

    const prRows = computeCareerPrDepthMatrix(acts, {
      schoolMode: false,
      nowMs: Date.UTC(2026, 10, 15, 12, 0, 0),
    });
    const keys = prRows.map((r) => r.bracketKey);
    expect(keys).toEqual(expect.arrayContaining(['400m', '5k', '50k']));

    const wma = computeAthleteWmaAndPeers({
      activities: acts,
      athleteProfile: { name: 'Elliot', primarySport: 'Running', birthMonthYear: '1988-05' } as never,
      prRows,
    });
    expect(wma.completedDistanceRows.some((r) => r.bracketKey === '400m')).toBe(true);
    expect(wma.completedDistanceRows.some((r) => r.bracketKey === '50k')).toBe(true);

    const row5k = wma.completedDistanceRows.find((r) => r.bracketKey === '5k')!;
    expect(row5k.allTime.displayTime).toBe('18:30');
    expect(row5k.ytd).not.toBeNull();
    expect(row5k.ytd!.displayTime).toBe('19:50');
    expect(row5k.ytdDeltaPct).toBeLessThan(0);
  });

  it('merges Strava gear non-destructively while preserving local MeetReady shoes and custom limits', () => {
    const local: AthleteGearItem[] = [
      {
        id: 'strava-g1',
        name: 'Pegasus 41',
        type: 'SHOE',
        distanceMeters: 200000,
        maxRecommendedMeters: 643738, // custom 400 mi limit
        primary: true,
        footwearClass: 'DAILY_TRAINER',
      },
      {
        id: 'local-spike-1',
        name: 'Dragonfly 2',
        type: 'SHOE',
        distanceMeters: 25000,
        maxRecommendedMeters: 128748,
        primary: false,
        footwearClass: 'CARBON_SUPER_SPIKE',
      },
    ];
    const incoming: AthleteGearItem[] = [
      {
        id: 'strava-g1',
        name: 'Pegasus 41',
        type: 'SHOE',
        distanceMeters: 350000, // updated odometer from Strava
        maxRecommendedMeters: 724205, // Strava default 450 mi — must NOT override custom limit!
        primary: true,
      },
    ];

    const merged = mergeExternalGearWithLocal(local, incoming);
    expect(merged).toHaveLength(2);
    const peg = merged.find((g) => g.id === 'strava-g1')!;
    expect(peg.distanceMeters).toBe(350000);
    expect(peg.maxRecommendedMeters).toBe(643738);
    expect(peg.footwearClass).toBe('DAILY_TRAINER');
    expect(merged.some((g) => g.id === 'local-spike-1')).toBe(true);
  });

  it('grounds Race Outlook with recency & detraining damping (no 5:37 outlook for 6:02 PR while untrained)', () => {
    const acts: UnifiedActivity[] = [
      // All-time 6:02 mile from 2 years ago
      mkRun({
        id: 'old-mile-pr',
        startDateLocal: '2024-06-01T08:00:00',
        name: 'Track Mile PR',
        isCompetitionDay: true,
        distanceMeters: 1609.344,
        movingTimeSecs: 362, // 6:02
      }),
      // Hardly any recent running (one slow easy jog in last 28d)
      mkRun({
        id: 'recent-jog',
        startDateLocal: '2026-12-28T09:00:00',
        name: 'Easy Jog',
        distanceMeters: 5000,
        movingTimeSecs: 1650, // ~8:51/mi
        avgPaceSecsPerKm: 330,
        gapPaceSecsPerKm: 330,
      }),
    ];
    const wellness: UnifiedWellnessDay[] = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-12-${String(12 + i).padStart(2, '0')}`,
      ctl: 11,
      atl: 8,
      tsb: 3,
      loadRatio: 0.7,
      rampRate: -1,
      hrvRMSSD: 55,
      hrvBaseline7d: 55,
      hrvNormalBandLow: 45,
      hrvNormalBandHigh: 65,
      hrvStatus: 'Balanced',
      restingHR: 54,
      sleepSecs: 27000,
      sleepScore: 80,
      sleepQuality: 80,
      sleepDebt7dSecs: 0,
      weightKg: 70,
      vo2MaxCycling: 0,
      vo2MaxRunning: 48,
      rideEftp: 0,
      rideWPrime: 0,
      ridePMax: 0,
      runEftp: 0,
      readinessStatus: 'Optimal',
      dailyLoad: 12,
    }));

    const report = computeAthleteRacePredictions({
      activities: acts,
      wellnessDays: wellness,
      nowMs: Date.UTC(2027, 0, 2, 12, 0, 0),
    });

    const milePred = report.predictions.find((p) => p.id === 'mile')!;
    expect(report.detrainingAdjusted).toBe(true);
    // Must NEVER predict 5:37 (337s) — should be slower than 6:02 (362s)!
    expect(milePred.predictedSecs).toBeGreaterThan(362);
  });

  it('filters Cohorts by year independently, excludes intervals on steadyAerobicOnly, and computes GAP EF deltas', () => {
    const acts: UnifiedActivity[] = [
      mkRun({ id: 'y25-a', startDateLocal: '2025-07-01T07:00:00', movingTimeSecs: 2400, gapPaceSecsPerKm: 250, avgHr: 140 }),
      mkRun({ id: 'y26-a', startDateLocal: '2026-07-01T07:00:00', movingTimeSecs: 2400, gapPaceSecsPerKm: 290, avgHr: 155 }),
      mkRun({ id: 'y26-iv', startDateLocal: '2026-07-04T07:00:00', name: '5 x 1000m Intervals', movingTimeSecs: 2400, gapPaceSecsPerKm: 230, avgHr: 165 }),
      mkRun({ id: 'y26-b', startDateLocal: '2026-11-01T07:00:00', movingTimeSecs: 2400, gapPaceSecsPerKm: 260, avgHr: 145 }),
    ];

    const res = computeActivityCohortClusters(acts, {
      groupBy: 'SEASON',
      colorBy: 'EF',
      distanceUnit: 'mi',
      yearFilter: 2026,
      steadyAerobicOnly: true,
    });

    const allIds = res.buckets.flatMap((b) => b.dots.map((d) => d.activityId));
    expect(allIds).not.toContain('y25-a');
    expect(allIds).not.toContain('y26-iv');
    expect(allIds).toEqual(expect.arrayContaining(['y26-a', 'y26-b']));
    expect(res.buckets.every((b) => typeof b.deltaVsOverallPct === 'number')).toBe(true);
  });
});
