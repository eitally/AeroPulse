import { describe, expect, it } from 'vitest';
import { buildTodayBentoSnapshot } from '../src/physiology/todayBentoEngine.ts';
import {
  buildTodayStickyLoopsSnapshot,
  computeCheckInReadinessDelta,
} from '../src/physiology/todayStickyLoopsEngine.ts';
import type { AthleteGearItem, SessionCheckInRecord, UnifiedActivity, UnifiedWellnessDay } from '../src/types.ts';

function makeAct(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    name: 'Morning Run',
    sportCategory: 'Running',
    distanceMeters: 10_000,
    movingTimeSecs: 2700,
    elevationGainMeters: 80,
    trainingLoad: 55,
    avgHr: 145,
    maxHr: 162,
    avgPaceSecsPerKm: 270,
    aerobicDecouplingPct: 2.1,
    routeLatLngs: [
      [37.305, -121.901],
      [37.308, -121.904],
      [37.311, -121.908],
      [37.315, -121.902],
      [37.319, -121.898],
    ],
    ...overrides,
  } as UnifiedActivity;
}

describe('todayStickyLoopsEngine', () => {
  it('computes all 10 sticky loops gracefully even with empty data', () => {
    const bento = buildTodayBentoSnapshot({
      activities: [],
      wellnessDays: [],
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
    });
    const snap = buildTodayStickyLoopsSnapshot({
      activities: [],
      wellnessDays: [],
      bentoSnapshot: bento,
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
    });

    expect(snap.podPulse).toEqual([]);
    expect(snap.sessionScorecard).toBeNull();
    expect(snap.streetConquest.hasGpsData).toBe(false);
    expect(snap.oneRunAwayBadge.name.length).toBeGreaterThan(0);
    expect(snap.weekCorridorLoop.totalRings).toBe(3);
    expect(snap.raceMissionControl).toBeNull();
    expect(snap.onTheLine.label).toContain('on the line');
    expect(snap.smartWindow.mode).toBe('WEATHER_WINDOW');
  });

  it('computes live check-in readiness deltas accurately', () => {
    expect(computeCheckInReadinessDelta(null)).toBe(0);
    expect(computeCheckInReadinessDelta({ legFeel: 'FRESH', sleepQuality: 'GREAT' })).toBe(4);
    expect(computeCheckInReadinessDelta({ legFeel: 'HEAVY', sleepQuality: 'ROUGH', painFlag: true })).toBe(-8);
    expect(computeCheckInReadinessDelta({ legFeel: 'NORMAL', sleepQuality: 'OK' })).toBe(0);
  });

  it('activates Race-Week Mission Control <=21d, Pod Pulse demo crew, Street Conquest, Scorecard, and Recovery Swap', () => {
    const acts: UnifiedActivity[] = [
      makeAct({ id: 'r1', startDateLocal: '2026-12-30T07:00:00', distanceMeters: 5000, movingTimeSecs: 1008, isCompetitionDay: true, sourceBadges: ['Official FAT'] }),
      makeAct({ id: 'r2', startDateLocal: '2026-12-31T07:00:00', distanceMeters: 10_800, movingTimeSecs: 3000, gearId: 'g1', gearName: 'Pegasus 41' }),
    ];
    const gear: AthleteGearItem[] = [
      { id: 'g1', name: 'Pegasus 41', type: 'SHOE', distanceMeters: 489_000, maxRecommendedMeters: 724_204, retired: false } as AthleteGearItem,
    ];
    const wellness: UnifiedWellnessDay[] = [
      { date: '2027-01-01', ctl: 44, atl: 39.5, tsb: 4.5 },
    ] as UnifiedWellnessDay[];
    const checkIns: SessionCheckInRecord[] = [
      { id: 'c1', date: '2026-12-31', rpe: 5, painFlag: false, createdAt: '2026-12-31T10:00:00Z' } as SessionCheckInRecord,
      { id: 'c2', date: '2027-01-01', rpe: 0, painFlag: false, createdAt: '2027-01-01T08:00:00Z' } as SessionCheckInRecord,
    ];

    const bento = buildTodayBentoSnapshot({
      activities: acts,
      wellnessDays: wellness,
      gearItems: gear,
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
    });

    const snap = buildTodayStickyLoopsSnapshot({
      activities: acts,
      wellnessDays: wellness,
      bentoSnapshot: bento,
      sessionCheckIns: checkIns,
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
      nextRaceCountdown: { title: 'BVAL League 5K', dateIso: '2027-01-07', days: 6 },
      isHighImpact: true,
      legFreshnessPct: 26,
      isSampleDemoMode: true,
      localCheckInOverride: { legFeel: 'FRESH', sleepQuality: 'GREAT' },
    });

    expect(snap.podPulse.length).toBe(5);
    expect(snap.sessionScorecard?.executionScore).toBeGreaterThanOrEqual(60);
    expect(snap.morningCheckIn.checkedInToday).toBe(true);
    expect(snap.morningCheckIn.rhythmDays).toBe(2);
    expect(snap.morningCheckIn.liveReadinessDelta).toBe(4);
    expect(snap.streetConquest.hasGpsData).toBe(true);
    expect(snap.raceMissionControl?.days).toBe(6);
    expect(snap.raceMissionControl?.splitBand.length).toBe(5);
    expect(snap.smartWindow.mode).toBe('RECOVERY_SWAP');
    expect(snap.smartWindow.canQuickSwapBike).toBe(true);
    expect(snap.oneRunAwayBadge.id).toBe('workhorse_shoe');
  });
});
