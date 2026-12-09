import { describe, expect, it } from 'vitest';
import { computeAthleteRacePredictions } from '../src/physiology/athleteRacePredictorEngine';
import { buildCompleteAthleteProfile } from '../src/utils/telemetryStorage';
import type { UnifiedActivity } from '../src/types';

function makeRunActivity(overrides: Partial<UnifiedActivity>): UnifiedActivity {
  return {
    id: `run-${Math.random().toString(36).slice(2, 7)}`,
    startDateLocal: '2026-11-15T08:00:00',
    name: 'Morning Run',
    sportCategory: 'Running',
    environment: 'OUTDOOR',
    subType: 'Track',
    movingTimeSecs: 1800,
    distanceMeters: 5000,
    elevationGainMeters: 20,
    trainingLoad: 55,
    avgHr: 155,
    maxHr: 182,
    aerobicDecouplingPct: 2.1,
    efficiencyFactor: 1.42,
    firstHalfEf: 1.43,
    secondHalfEf: 1.41,
    zoneSecs: { hr: [300, 900, 400, 200, 0, 0, 0] },
    segmentEfforts: [],
    stravaPrCount: 0,
    sourceBadges: ['Strava'],
    ...overrides,
  };
}

describe('athleteRacePredictorEngine', () => {
  it('always provides baseline 5K/10K/Half + VDOT and adds predictions for any previously run distance (400m, 800m, Mile, Marathon)', () => {
    const profile = buildCompleteAthleteProfile({ thresholdPaceSecsPerKm: 228 });
    const activities: UnifiedActivity[] = [
      makeRunActivity({
        id: 'race-400',
        name: 'League Twilight 400m Finals',
        isCompetitionDay: true,
        distanceMeters: 400,
        movingTimeSecs: 53.2,
      }),
      makeRunActivity({
        id: 'race-800',
        name: 'Invitational 800m',
        isCompetitionDay: true,
        distanceMeters: 800,
        movingTimeSecs: 121.4,
      }),
      makeRunActivity({
        id: 'race-mile',
        name: 'Road Mile Time Trial',
        subType: 'Road',
        isCompetitionDay: true,
        distanceMeters: 1609,
        movingTimeSecs: 294,
      }),
      makeRunActivity({
        id: 'race-marathon',
        name: 'Autumn Marathon',
        subType: 'Road',
        isCompetitionDay: true,
        distanceMeters: 42195,
        movingTimeSecs: 10200,
      }),
    ];

    const report = computeAthleteRacePredictions({
      activities,
      athleteProfile: profile,
    });

    const ids = report.predictions.map((p) => p.id);
    expect(ids).toEqual(['400m', '800m', 'mile', '5k', '10k', 'half', 'marathon']);

    const pred400 = report.predictions.find((p) => p.id === '400m')!;
    const pred800 = report.predictions.find((p) => p.id === '800m')!;
    expect(pred400.previouslyRun).toBe(true);
    expect(pred400.previousBestFormatted).toBe('53.2s');
    expect(pred400.model).toBe('SPEED_RESERVE');
    expect(pred400.predictedSecs).toBeGreaterThan(48);
    expect(pred400.predictedSecs).toBeLessThan(62);

    expect(pred800.previouslyRun).toBe(true);
    expect(pred800.previousBestFormatted).toBe('2:01.4');
    expect(pred800.model).toBe('SPEED_RESERVE');
    expect(pred800.predictedSecs).toBeGreaterThan(110);
    expect(pred800.predictedSecs).toBeLessThan(145);

    // Predicted durations increase strictly with distance
    for (let i = 1; i < report.predictions.length; i++) {
      expect(report.predictions[i].predictedSecs).toBeGreaterThan(
        report.predictions[i - 1].predictedSecs
      );
    }
  });

  it('calibrates 400m/800m predictions faster for fast-twitch sprinter/800m specialists than pure aerobic profiles', () => {
    const baseProfile = buildCompleteAthleteProfile({ thresholdPaceSecsPerKm: 240 });
    const pureEndurance = computeAthleteRacePredictions({
      activities: [
        makeRunActivity({
          id: 'r800-slow-ms',
          name: 'Club 800m',
          isCompetitionDay: true,
          distanceMeters: 800,
          movingTimeSecs: 138,
        }),
      ],
      athleteProfile: baseProfile,
    });
    const fastTwitch = computeAthleteRacePredictions({
      activities: [
        makeRunActivity({
          id: 'r400-fast',
          name: 'Track Meet 400m',
          isCompetitionDay: true,
          distanceMeters: 400,
          movingTimeSecs: 50.1,
        }),
        makeRunActivity({
          id: 'r800-fast',
          name: 'Track Meet 800m',
          isCompetitionDay: true,
          distanceMeters: 800,
          movingTimeSecs: 118,
        }),
      ],
      athleteProfile: baseProfile,
    });

    const p800End = pureEndurance.predictions.find((p) => p.id === '800m')!.predictedSecs;
    const p800Fast = fastTwitch.predictions.find((p) => p.id === '800m')!.predictedSecs;
    expect(p800Fast).toBeLessThan(p800End);
  });
});
