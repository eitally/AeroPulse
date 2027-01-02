import { describe, expect, it } from 'vitest';
import type { AthleteGearItem, UnifiedActivity } from '../src/types';
import {
  computeBiomechanicsAndGearTrends,
  computeDualLensPaceProgression,
  computeHistoricalTrainingBands,
} from '../src/physiology/retrospectivePerformanceEngine';
import { resolveRaceMetadata } from '../src/physiology/racePackEngine';

function makeRun(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    source: 'GARMIN',
    name: 'Steady Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 10000,
    movingTimeSecs: 2600,
    elapsedTimeSecs: 2600,
    elevationGainMeters: 40,
    avgPaceSecsPerKm: 260,
    gapPaceSecsPerKm: 258,
    avgHr: 145,
    maxHr: 162,
    avgCadence: 176,
    trainingLoad: 62,
    intensityFactor: 0.78,
    efficiencyFactor: 1.58,
    aerobicDecouplingPct: 2.1,
    streams: undefined,
    ...overrides,
  } as UnifiedActivity;
}

describe('Progress Page Polish Engine Guarantees', () => {
  it('strictly decouples Pace and HR training bands when zoneSecs.pace is absent', () => {
    const acts: UnifiedActivity[] = [
      makeRun({
        id: 'hr-only-1',
        startDateLocal: '2026-06-10T07:00:00',
        distanceMeters: 8000,
        movingTimeSecs: 1680, // 210s/km (~5:38/mi) => fast vs 245s/km LT2 (Z5/Z6!)
        avgPaceSecsPerKm: 210,
        avgHr: 132, // low HR vs 172 LTHR (Z1!)
        zoneSecs: { hr: [1500, 180, 0, 0, 0, 0, 0] },
      }),
    ];

    const profile = {
      thresholdPaceSecsPerKm: 245,
      runLthr: 172,
    } as any;

    const paceBands = computeHistoricalTrainingBands(acts, {
      mode: 'PACE',
      granularity: 'MONTHLY',
      athleteProfile: profile,
    });
    const hrBands = computeHistoricalTrainingBands(acts, {
      mode: 'HR',
      granularity: 'MONTHLY',
      athleteProfile: profile,
    });

    expect(paceBands).toHaveLength(1);
    expect(hrBands).toHaveLength(1);
    // HR band reflects the supplied HR zones (mostly Z1)
    expect(hrBands[0].zonePct[0]).toBeGreaterThanOrEqual(80);
    // Pace band must NOT silently copy HR zones — fast pace lands in Z5/Z6
    expect(paceBands[0].zonePct[0]).toBe(0);
    expect(paceBands[0].zonePct[4] + paceBands[0].zonePct[5]).toBeGreaterThanOrEqual(90);
  });

  it('suppresses 90-day Peak Frontier extrapolation on short (<21d) spans and filters slow outliers', () => {
    const shortSpanActs: UnifiedActivity[] = [
      makeRun({
        id: 's1',
        startDateLocal: '2026-12-20T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1000,
        avgPaceSecsPerKm: 200,
      }),
      makeRun({
        id: 's2',
        startDateLocal: '2026-12-28T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1200,
        avgPaceSecsPerKm: 240,
      }),
    ];
    const shortRes = computeDualLensPaceProgression(shortSpanActs, { distanceUnit: 'mi' });
    expect(shortRes.peakSlopeSecsPer90d).toBeNull();

    // Longer span with 1 slow outlier (different month) should exclude outlier from Peak Frontier slope
    const outlierActs: UnifiedActivity[] = [
      makeRun({
        id: 'm1',
        startDateLocal: '2026-06-05T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1020,
        avgPaceSecsPerKm: 204,
      }),
      makeRun({
        id: 'm2',
        startDateLocal: '2026-07-05T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1010,
        avgPaceSecsPerKm: 202,
      }),
      makeRun({
        id: 'm3',
        startDateLocal: '2026-08-05T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1650, // very slow recovery month outlier
        avgPaceSecsPerKm: 330,
      }),
      makeRun({
        id: 'm4',
        startDateLocal: '2026-09-05T07:00:00',
        distanceMeters: 5000,
        movingTimeSecs: 1000,
        avgPaceSecsPerKm: 200,
      }),
    ];
    const outRes = computeDualLensPaceProgression(outlierActs, { distanceUnit: 'mi' });
    expect(outRes.peakSlopeSecsPer90d).not.toBeNull();
    // Peak trend should be improving (negative seconds per 90d), not dragged positive by the outlier
    expect(outRes.peakSlopeSecsPer90d!).toBeLessThan(0);
  });

  it('attributes untagged running activities to primary active shoe in Footwear Efficiency', () => {
    const gear: AthleteGearItem[] = [
      {
        id: 'peg-41',
        name: 'Pegasus 41',
        type: 'SHOE',
        distanceMeters: 480000,
        maxRecommendedMeters: 724205,
        primary: true,
        retired: false,
      },
    ];
    const acts: UnifiedActivity[] = [
      makeRun({ id: 'r1', startDateLocal: '2026-10-01T07:00:00', gearId: undefined, gearName: undefined }),
      makeRun({ id: 'r2', startDateLocal: '2026-10-03T07:00:00', gearId: undefined, gearName: undefined }),
    ];
    const bio = computeBiomechanicsAndGearTrends(acts, gear, { distanceUnit: 'mi' });
    expect(bio.footwearRows).toHaveLength(1);
    expect(bio.footwearRows[0].name).toBe('Pegasus 41');
    expect(bio.footwearRows[0].runCount).toBe(2);
    // Should preserve odometer baseline rather than double-counting
    expect(bio.footwearRows[0].distanceMeters).toBe(480000);
  });

  it('excludes structured interval workouts from auto-detected races while preserving Official FAT', () => {
    const workout = makeRun({
      id: 'w-cruise',
      startDateLocal: '2026-10-12T07:00:00',
      name: '5 x 1600m Cruise Threshold @ LT2',
      distanceMeters: 8000,
    });
    expect(resolveRaceMetadata(workout).isRace).toBe(false);

    const official = makeRun({
      id: 'r-fat',
      startDateLocal: '2026-09-20T18:30:00',
      name: 'Twilight Track 5000m Opener (Official FAT)',
      distanceMeters: 5000,
      movingTimeSecs: 1008.42,
      officialRaceData: {
        meetName: 'Twilight Track 5000m Opener',
        eventLabel: '5000m',
        eventDistanceMeters: 5000,
        fatTimeSecs: 1008.42,
        displayFatTime: '16:48.42',
        platform: 'Official FAT',
        trackType: 'OUTDOOR_400M',
        lapSplitsSecs: [],
        vdotScore: 60.5,
        includeWarmupCooldown: false,
      },
    });
    const meta = resolveRaceMetadata(official);
    expect(meta.isRace).toBe(true);
    expect(meta.source).toBe('OFFICIAL_FAT');
  });
});
