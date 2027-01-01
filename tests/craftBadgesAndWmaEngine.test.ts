import { describe, expect, it } from 'vitest';
import {
  CRAFT_BADGES_CATALOG,
  evaluateAllCraftBadges,
} from '../src/physiology/craftBadgesEngine';
import {
  computeAthleteWmaAndPeers,
  computeWmaAgeGrade,
} from '../src/physiology/wmaAgeGradingEngine';
import {
  buildRacePackDossier,
  isValidExternalHttpsUrl,
  resolveRaceMetadata,
} from '../src/physiology/racePackEngine';
import { computeShoeRotationIntelligence } from '../src/physiology/shoeIntelligenceEngine';
import {
  CANONICAL_WORKOUT_RECIPES,
  resolveWorkoutRecipeBySlug,
  scaleRecipeFor5kTime,
} from '../src/utils/workoutRecipeCatalog';
import type { AthleteGearItem, UnifiedActivity } from '../src/types';

function mkRun(overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }): UnifiedActivity {
  return {
    sourceBadges: ['Garmin'],
    name: 'Easy Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 8000,
    movingTimeSecs: 2400,
    elevationGainMeters: 40,
    avgHr: 145,
    maxHr: 165,
    trainingLoad: 55,
    intensityFactor: 0.74,
    aerobicDecouplingPct: 2.0,
    efficiencyFactor: 1.42,
    firstHalfEf: 1.41,
    secondHalfEf: 1.43,
    variabilityIndex: 1.02,
    zoneSecs: { hr: [] },
    stravaPrCount: 0,
    segmentEfforts: [],
    ...overrides,
  };
}

describe('Craft Badges (100 total, 15 hidden), WMA, Race Pack, Recipes & Shoe Intelligence', () => {
  it('defines exactly 100 unique Craft Badges with 15 hidden surprises and zero weight/calorie badges', () => {
    expect(CRAFT_BADGES_CATALOG.length).toBe(100);
    const ids = new Set(CRAFT_BADGES_CATALOG.map((b) => b.id));
    expect(ids.size).toBe(100);
    const hidden = CRAFT_BADGES_CATALOG.filter((b) => b.hidden);
    expect(hidden.length).toBe(15);
    for (const b of CRAFT_BADGES_CATALOG) {
      expect(b.name).not.toMatch(/\b(weight|calorie|kcal|bmi|lbs)\b/i);
      expect(b.criteriaShort).not.toMatch(/\b(weight|calorie|kcal|bmi|lbs)\b/i);
    }
  });

  it('unlocks inclusive, hidden, and shared-recipe badges accurately', () => {
    const acts: UnifiedActivity[] = [
      mkRun({
        id: 'r1',
        startDateLocal: '2026-02-29T23:10:00',
        distanceMeters: 5000,
        movingTimeSecs: 1400,
        quickLog: {
          rpe: 7,
          feelRating: 'STRONG',
          notes: 'Great run',
          sharedRecipeSlug: 'mona-fartlek',
          loggedAt: '2026-02-29T23:45:00Z',
        },
      }),
    ];
    const evals = evaluateAllCraftBadges({
      activities: acts,
      recipeGamification: {
        createdCount: 1,
        sharedCount: 1,
        scaledCount: 0,
        completedCount: 0,
        completedSlugs: [],
        updatedAt: '2026-03-01T00:00:00Z',
      },
    });
    const byId = new Map(evals.map((e) => [e.def.id, e]));
    expect(byId.get('first_mark')?.unlocked).toBe(true);
    expect(byId.get('first_5k')?.unlocked).toBe(true);
    expect(byId.get('midnight_oil')?.unlocked).toBe(true);
    expect(byId.get('midnight_oil')?.revealed).toBe(true);
    expect(byId.get('leap_day')?.unlocked).toBe(true);
    expect(byId.get('recipe_author')?.unlocked).toBe(true);
    expect(byId.get('deep_freeze')?.revealed).toBe(false);
  });

  it('computes WMA 2023 age-graded scores and connected friends peer standing', () => {
    const wma = computeWmaAgeGrade({ distanceMeters: 5000, timeSecs: 1008.42, age: 38, sex: 'M' });
    expect(wma.pct).toBeGreaterThan(74);
    expect(wma.pct).toBeLessThan(88);

    const res = computeAthleteWmaAndPeers({
      activities: [mkRun({ id: 'a1', startDateLocal: '2026-05-01T07:00:00' })],
      athleteProfile: { name: 'Elliot', primarySport: 'Running', birthMonthYear: '1988-05' } as never,
      prRows: [
        {
          bracketKey: '5k',
          label: '5K',
          targetMeters: 5000,
          allTimeBest: {
            activityId: 'a1',
            activityName: '5K',
            date: '2026-05-01',
            timeSecs: 1008.42,
            paceSecsPerKm: 201.6,
            displayTime: '16:48.42',
            sourceLabel: 'FAT',
            isOfficial: true,
            vdot: 60,
          },
          officialFatBest: null,
          gpsInterpolatedBest: null,
          trailing12MoBest: null,
          trailing12MoDeltaSecs: null,
          isMatchedIn12Mo: true,
          lifetimeRunsAtOrAboveDistance: 10,
          effectiveVdot: 60,
          vdotDeltaVsAnchor: 0,
          estimatedDeltaSecsToAnchor: null,
          isStrongestAnchor: true,
          isRipeBreakthroughCandidate: false,
        },
      ],
      podMembers: [
        {
          memberId: 'f1',
          displayName: 'Maya K.',
          initials: 'MK',
          publicHandle: 'maya-k',
          weeklyMiles: 48,
          zoneLowPct: 70,
          zoneModPct: 15,
          zoneHighPct: 15,
          wmaBestPct: 81.2,
          consistencyWeeks: 30,
          updatedAt: '2026-05-01T00:00:00Z',
        },
      ],
    });
    expect(res.friendsStanding.length).toBe(2);
    expect(res.friendsStanding[0].displayName).toBe('Maya K.');
    expect(res.cohortSuppressedForMinor).toBe(false);
  });

  it('auto-detects & manually tags races while keeping BOTH official timing and watch telemetry', () => {
    expect(isValidExternalHttpsUrl('https://www.athletic.net/meet/123')).toBe(true);
    expect(isValidExternalHttpsUrl('javascript:alert(1)')).toBe(false);

    const tagged = mkRun({
      id: 'rc1',
      startDateLocal: '2026-05-03T08:00:00',
      name: 'Morning Run',
      distanceMeters: 5050,
      movingTimeSecs: 1012,
      avgHr: 178,
      quickLog: {
        rpe: 10,
        feelRating: 'STRONG',
        isRace: true,
        raceEventName: 'Eugene 5K',
        officialResultUrl: 'https://results.example.com/eugene-5k',
        officialTimeSecs: 1008.42,
        officialDisplayTime: '16:48.42',
        officialPlaceFinish: '4th AG',
        loggedAt: '2026-05-03T09:00:00Z',
      },
    });
    const meta = resolveRaceMetadata(tagged);
    expect(meta.isRace).toBe(true);
    expect(meta.officialDisplayTime).toBe('16:48.42');
    expect(meta.hasWatchTelemetry).toBe(true);
    expect(meta.watchDistanceMeters).toBe(5050);

    const dossier = buildRacePackDossier(tagged, [tagged], undefined, 'mi');
    expect(dossier.buildBeams.length).toBe(3);
  });

  it('detects shoe efficiency deltas and cushion fade alerts', () => {
    const gear: AthleteGearItem[] = [
      { id: 'vf3', name: 'Nike Vaporfly 3', type: 'SHOE', primary: false, distanceMeters: 180000, maxRecommendedMeters: 400000, retired: false },
      { id: 'peg', name: 'Nike Pegasus 41', type: 'SHOE', primary: true, distanceMeters: 580000, maxRecommendedMeters: 643737, retired: false },
    ];
    const acts: UnifiedActivity[] = [
      mkRun({ id: 'v1', startDateLocal: '2026-03-01T07:00:00', gearId: 'vf3', distanceMeters: 10000, movingTimeSecs: 2400, avgHr: 150 }),
      mkRun({ id: 'v2', startDateLocal: '2026-03-08T07:00:00', gearId: 'vf3', distanceMeters: 10000, movingTimeSecs: 2410, avgHr: 150 }),
      mkRun({ id: 'p1', startDateLocal: '2026-03-02T07:00:00', gearId: 'peg', distanceMeters: 10000, movingTimeSecs: 2600, avgHr: 150 }),
      mkRun({ id: 'p2', startDateLocal: '2026-03-09T07:00:00', gearId: 'peg', distanceMeters: 10000, movingTimeSecs: 2610, avgHr: 150 }),
    ];
    const rows = computeShoeRotationIntelligence(acts, gear, 'mi');
    const peg = rows.find((r) => r.gearId === 'peg');
    const vf = rows.find((r) => r.gearId === 'vf3');
    expect(peg?.retireSoon).toBe(true);
    expect(vf?.isFastestPair).toBe(true);
  });

  it('scales canonical workout recipes by 5K time', () => {
    expect(CANONICAL_WORKOUT_RECIPES.length).toBeGreaterThanOrEqual(5);
    const mona = resolveWorkoutRecipeBySlug('mona-fartlek');
    expect(mona).not.toBeNull();
    const scaled = scaleRecipeFor5kTime(mona!, 1110, 'mi'); // 18:30 5K
    expect(scaled.onPaceLabel).toMatch(/^\d:\d{2}$/);
    expect(scaled.floatPaceLabel).toMatch(/^\d:\d{2}$/);
  });
});
