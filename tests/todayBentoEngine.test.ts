import { describe, expect, it } from 'vitest';
import { buildTodayBentoSnapshot, getMondayIso } from '../src/physiology/todayBentoEngine.ts';
import type { AthleteGearItem, PlannedWorkoutEvent, UnifiedActivity, UnifiedWellnessDay } from '../src/types.ts';

function makeAct(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    provider: 'strava',
    name: 'Morning Run',
    sportCategory: 'Running',
    distanceMeters: 10_000,
    movingTimeSecs: 2700,
    elapsedTimeSecs: 2700,
    elevationGainMeters: 80,
    trainingLoad: 55,
    avgHr: 145,
    maxHr: 162,
    ...overrides,
  } as UnifiedActivity;
}

describe('todayBentoEngine', () => {
  it('handles empty activities gracefully without NaN or crashes', () => {
    const snap = buildTodayBentoSnapshot({
      activities: [],
      wellnessDays: [],
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
    });

    expect(snap.thisWeek.past12Weeks).toHaveLength(12);
    expect(snap.thisWeek.timeLabel).toBe('0m');
    expect(snap.thisWeek.distanceLabel).toBe('0.0 mi');
    expect(snap.trainingLog.thisWeekDays).toHaveLength(7);
    expect(snap.trainingLog.lastWeekDays).toHaveLength(7);
    expect(snap.weeklyEffort.dailySeries).toHaveLength(7);
    expect(snap.consistency.streakWeeks).toBe(0);
    expect(snap.trainingZones.bars.reduce((s, b) => s + b.pct, 0)).toBe(100);
    expect(snap.primaryShoe).toBeNull();
  });

  it('aligns ISO weeks to Monday correctly across year boundaries', () => {
    expect(getMondayIso('2027-01-01')).toBe('2026-12-28');
    expect(getMondayIso('2027-01-03')).toBe('2026-12-28');
    expect(getMondayIso('2027-01-04')).toBe('2027-01-04');
  });

  it('filters by sportFilter, projects next-week planned volume, and computes bubbles/corridor/zones/shoes', () => {
    const acts: UnifiedActivity[] = [
      // This week (Mon 2026-12-28 .. Fri 2027-01-01)
      makeAct({
        id: 'a1',
        startDateLocal: '2026-12-28T07:00:00',
        name: 'Easy Aerobic Run',
        distanceMeters: 8047,
        movingTimeSecs: 2400,
        trainingLoad: 48,
        gearId: 'g1',
        gearName: 'Pegasus 41',
      }),
      makeAct({
        id: 'a2',
        startDateLocal: '2026-12-29T07:00:00',
        name: '5K Track Time Trial',
        distanceMeters: 5000,
        movingTimeSecs: 1008,
        trainingLoad: 72,
        isCompetitionDay: true,
        sourceBadges: ['Official FAT'],
        gearId: 'g1',
        gearName: 'Pegasus 41',
      }),
      makeAct({
        id: 'a3',
        startDateLocal: '2026-12-31T08:00:00',
        name: 'Recovery Ride',
        sportCategory: 'Cycling',
        distanceMeters: 30_000,
        movingTimeSecs: 3600,
        trainingLoad: 42,
      }),
      // Last week
      makeAct({
        id: 'a4',
        startDateLocal: '2026-12-22T07:00:00',
        name: 'Tempo Cruise',
        distanceMeters: 12_000,
        movingTimeSecs: 3200,
        trainingLoad: 78,
      }),
      // 2 weeks ago
      makeAct({
        id: 'a5',
        startDateLocal: '2026-12-15T07:00:00',
        name: 'Long Run',
        distanceMeters: 18_000,
        movingTimeSecs: 4900,
        trainingLoad: 110,
      }),
    ];

    const planned: PlannedWorkoutEvent[] = [
      {
        id: 'p1',
        date: '2027-01-05',
        name: 'Threshold 4x6m',
        sportCategory: 'Running',
        environmentPreference: 'OUTDOOR',
        description: '4x6m threshold intervals',
        targetZoneSummary: 'Z4 Threshold',
        plannedDurationSecs: 3240,
        plannedLoad: 70,
        workoutSyntax: '',
      },
    ];

    const gear: AthleteGearItem[] = [
      {
        id: 'g1',
        name: 'Pegasus 41',
        type: 'SHOE',
        distanceMeters: 389_000,
        maxRecommendedMeters: 724_204,
        retired: false,
      } as AthleteGearItem,
    ];

    const wellness: UnifiedWellnessDay[] = [
      { date: '2026-10-05', ctl: 36, atl: 34, tsb: 2 },
      { date: '2027-01-01', ctl: 40.5, atl: 36.2, tsb: 4.3 },
    ] as UnifiedWellnessDay[];

    const allSnap = buildTodayBentoSnapshot({
      activities: acts,
      wellnessDays: wellness,
      plannedEvents: planned,
      gearItems: gear,
      distanceUnit: 'mi',
      sportFilter: 'ALL',
      todayIso: '2027-01-01',
    });

    expect(allSnap.availableSports.map((s) => s.id)).toEqual(['ALL', 'Running', 'Cycling']);
    expect(allSnap.thisWeek.sessionCount).toBe(3);
    expect(allSnap.thisWeek.loadTss).toBe(162);
    expect(allSnap.thisWeek.projectedNextWeek.distanceMeters).toBeGreaterThan(0);
    expect(allSnap.consistency.streakWeeks).toBe(3);
    expect(allSnap.trainingLog.thisWeekDays[1].tone).toBe('hard'); // Tue 5K race
    expect(allSnap.trainingLog.thisWeekDays[3].tone).toBe('bike'); // Thu Recovery Ride
    expect(allSnap.trainingLog.thisWeekDays[1].radiusPx).toBeGreaterThan(0);
    expect(allSnap.trainingLog.thisWeekDays[2].radiusPx).toBe(0);
    expect(allSnap.weeklyEffort.dailySeries[4].isToday).toBe(true);
    expect(allSnap.weeklyEffort.dailySeries[5].cumLoad).toBeNull();
    expect(allSnap.trainingZones.bars.reduce((s, b) => s + b.pct, 0)).toBe(100);
    expect(allSnap.bestEfforts.some((b) => b.label === '5K' && b.isOfficial)).toBe(true);
    expect(allSnap.primaryShoe?.name).toBe('Pegasus 41');
    expect(allSnap.primaryShoe?.pct).toBe(54);

    const runSnap = buildTodayBentoSnapshot({
      activities: acts,
      wellnessDays: wellness,
      plannedEvents: planned,
      gearItems: gear,
      distanceUnit: 'mi',
      sportFilter: 'Running',
      todayIso: '2027-01-01',
    });

    expect(runSnap.thisWeek.sessionCount).toBe(2);
    expect(runSnap.thisWeek.loadTss).toBe(120);
  });
});
