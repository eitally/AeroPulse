import { describe, expect, it } from 'vitest';
import type { PlannedWorkoutEvent, UnifiedActivity, UnifiedWellnessDay } from '../src/types';
import {
  buildWeeklyBroadsheetDigest,
  buildWeeklyDigestPlainText,
} from '../src/physiology/weeklyBroadsheetEngine';
import { simulateRaceTaperPlan } from '../src/physiology/taperSimulatorEngine';

function makeAct(overrides: Partial<UnifiedActivity>): UnifiedActivity {
  return {
    id: overrides.id || 'act-1',
    name: overrides.name || 'Easy Aerobic Run',
    sportCategory: overrides.sportCategory || 'Running',
    subType: overrides.subType || 'Road',
    environment: overrides.environment || 'OUTDOOR',
    startDateLocal: overrides.startDateLocal || '2026-12-29T07:00:00',
    movingTimeSecs: overrides.movingTimeSecs ?? 2400,
    distanceMeters: overrides.distanceMeters ?? 8000,
    elevationGainMeters: overrides.elevationGainMeters ?? 55,
    trainingLoad: overrides.trainingLoad ?? 55,
    avgHr: overrides.avgHr ?? 144,
    maxHr: overrides.maxHr ?? 162,
    avgPaceSecsPerKm: overrides.avgPaceSecsPerKm ?? 300,
    aerobicDecouplingPct: overrides.aerobicDecouplingPct ?? 2.1,
    efficiencyFactor: overrides.efficiencyFactor ?? 1.4,
    firstHalfEf: 1.41,
    secondHalfEf: 1.39,
    sourceBadges: ['Garmin'],
    ...overrides,
  } as UnifiedActivity;
}

describe('Weekly Broadsheet Digest & Taper Simulator', () => {
  it('compiles a 7-day M-T-W-R-F-S-S broadsheet excluding excluded activities and picking highlight/next key', () => {
    const activities: UnifiedActivity[] = [
      // Previous week (Dec 21-27, 2026)
      makeAct({ id: 'prev-1', startDateLocal: '2026-12-22T07:00:00', distanceMeters: 10000, trainingLoad: 62 }),
      // Current week (Dec 28 - Jan 3, 2027)
      makeAct({ id: 'cur-mon', name: 'Monday Easy', startDateLocal: '2026-12-28T07:00:00', distanceMeters: 8000, trainingLoad: 48 }),
      makeAct({ id: 'cur-wed', name: 'Track Threshold 4x6m', startDateLocal: '2026-12-30T07:00:00', distanceMeters: 12000, trainingLoad: 92, avgPaceSecsPerKm: 235 }),
      makeAct({
        id: 'cur-excl',
        name: 'Dog Walk Glitch',
        startDateLocal: '2026-12-31T10:00:00',
        distanceMeters: 5000,
        trainingLoad: 30,
        quickLog: {
          rpe: 3,
          feelRating: 'NORMAL',
          loggedAt: '2026-12-31T11:00:00Z',
          excludeFromMetrics: true,
          excludeReason: 'Bad GPS spike',
        },
      }),
    ];
    const wellnessDays: UnifiedWellnessDay[] = [
      { date: '2026-12-27', ctl: 40.0, atl: 42.0, tsb: -2.0 } as UnifiedWellnessDay,
      { date: '2026-12-31', ctl: 41.8, atl: 39.2, tsb: 2.6 } as UnifiedWellnessDay,
    ];
    const plannedEvents: PlannedWorkoutEvent[] = [
      {
        id: 'ev-next',
        date: '2027-01-06',
        name: 'CV 1000m Repeats',
        sportCategory: 'Running',
        environmentPreference: 'OUTDOOR',
        plannedDurationSecs: 3000,
        plannedLoad: 78,
        description: 'CV track session',
        targetZoneSummary: 'Z4',
      },
    ];

    const digest = buildWeeklyBroadsheetDigest({
      activities,
      wellnessDays,
      plannedEvents,
      anchorDateIso: '2026-12-31',
    });

    expect(digest.days.map((d) => d.label)).toEqual(['M', 'T', 'W', 'R', 'F', 'S', 'S']);
    expect(digest.runCount).toBe(2);
    expect(digest.excludedCount).toBe(1);
    expect(digest.totalDistanceMeters).toBe(20000);
    expect(digest.volumeDeltaPct).toBe(100);
    expect(digest.ctlDelta).toBeCloseTo(1.8, 1);
    expect(digest.highlightSession?.activityId).toBe('cur-wed');
    expect(digest.nextKeySession?.name).toBe('CV 1000m Repeats');
    expect(digest.streakWeeks).toBe(2);

    const text = buildWeeklyDigestPlainText(digest, 'mi');
    expect(text).toContain('MeetReady Weekly Broadsheet');
    expect(text).toContain('Track Threshold 4x6m');
    expect(text).toContain('CV 1000m Repeats');
  });

  it('handles empty activities gracefully without NaN', () => {
    const digest = buildWeeklyBroadsheetDigest({ activities: [], anchorDateIso: '2027-01-01' });
    expect(digest.runCount).toBe(0);
    expect(digest.totalDistanceMeters).toBe(0);
    expect(digest.days).toHaveLength(7);
    expect(Number.isFinite(digest.ctlEnd)).toBe(true);
  });

  it('projects higher race-day freshness with deeper taper and flags aggressive ramp risk', () => {
    const conservative = simulateRaceTaperPlan({
      distanceId: 'half',
      weeksToRace: 8,
      currentWeeklyMeters: 48000,
      peakWeeklyMeters: 56000,
      taperWeeks: 2,
      taperReductionPct: 25,
      currentCtl: 42,
      currentAtl: 42,
      thresholdPaceSecsPerKm: 235,
    });
    const deeperTaper = simulateRaceTaperPlan({
      distanceId: 'half',
      weeksToRace: 8,
      currentWeeklyMeters: 48000,
      peakWeeklyMeters: 56000,
      taperWeeks: 2,
      taperReductionPct: 50,
      currentCtl: 42,
      currentAtl: 42,
      thresholdPaceSecsPerKm: 235,
    });
    const aggressiveRamp = simulateRaceTaperPlan({
      distanceId: 'marathon',
      weeksToRace: 6,
      currentWeeklyMeters: 30000,
      peakWeeklyMeters: 96000,
      taperWeeks: 1,
      taperReductionPct: 30,
      currentCtl: 32,
      currentAtl: 30,
      thresholdPaceSecsPerKm: 250,
    });

    expect(deeperTaper.raceDayTsb).toBeGreaterThan(conservative.raceDayTsb);
    expect(aggressiveRamp.boneStressRisk).toBe('HIGH');
    expect(conservative.weeks).toHaveLength(8);
    expect(conservative.days).toHaveLength(56);
    expect(conservative.predictedRaceFormatted).toMatch(/^\d+:\d{2}:\d{2}$/);
    expect(Number.isFinite(conservative.raceDayCtl)).toBe(true);
  });

  it('honors baselineRaceSecsOverride so Taper matches Overview predictor to the exact second', () => {
    const overridden = simulateRaceTaperPlan({
      distanceId: 'half',
      weeksToRace: 8,
      currentWeeklyMeters: 48000,
      peakWeeklyMeters: 56000,
      taperWeeks: 2,
      taperReductionPct: 35,
      currentCtl: 42,
      currentAtl: 42,
      baselineRaceSecsOverride: 4699,
    });
    expect(overridden.baselineRaceSecs).toBe(4699);
    expect(overridden.baselineRaceFormatted).toBe('1:18:19');
  });
});
