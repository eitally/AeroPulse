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

describe('Craft Badges (112 total, 15 hidden, 12 Breakthroughs & PRs), WMA, Race Pack, Recipes & Shoe Intelligence', () => {
  it('defines exactly 112 unique Craft Badges with 15 hidden surprises and zero weight/calorie badges', () => {
    expect(CRAFT_BADGES_CATALOG.length).toBe(112);
    const ids = new Set(CRAFT_BADGES_CATALOG.map((b) => b.id));
    expect(ids.size).toBe(112);
    const hidden = CRAFT_BADGES_CATALOG.filter((b) => b.hidden);
    expect(hidden.length).toBe(15);
    const prBadges = CRAFT_BADGES_CATALOG.filter((b) => b.category === 'BREAKTHROUGHS_PRS');
    expect(prBadges.length).toBe(12);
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

    // Every badge exposes valid provenance metadata
    for (const e of evals) {
      expect(['SINGLE_ACTIVITY', 'MULTI_ACTIVITY', 'GEAR_OR_PROFILE']).toContain(e.evidenceBasis);
      expect(e.evidenceSummary.length).toBeGreaterThan(0);
      expect(e.evidenceExplanation.length).toBeGreaterThan(0);
    }

    // Single-activity badge links directly to unlocking workout & exact date
    const first5k = byId.get('first_5k')!;
    expect(first5k.evidenceBasis).toBe('SINGLE_ACTIVITY');
    expect(first5k.unlockedAtIso).toBe('2026-02-29');
    expect(first5k.unlockingActivity?.activityId).toBe('r1');
    expect(first5k.qualifyingActivities[0]?.activityId).toBe('r1');

    // Unrevealed hidden badge masks activity provenance
    const deepFreeze = byId.get('deep_freeze')!;
    expect(deepFreeze.evidenceSummary).toBe('Hidden until earned');
    expect(deepFreeze.qualifyingActivities).toEqual([]);
  });

  it('tracks multi-activity provenance, exact unlocking date, and partial in-progress sessions', () => {
    const dawnRuns: UnifiedActivity[] = Array.from({ length: 10 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return mkRun({
        id: `dawn-${idx + 1}`,
        name: `Morning Loop ${idx + 1}`,
        startDateLocal: `2026-01-${day}T06:15:00`,
        distanceMeters: 6437,
        movingTimeSecs: 1920,
      });
    });
    // Add a later afternoon run to prove unlockedAtIso uses the 10th dawn run, not latestIso
    const laterPm = mkRun({
      id: 'pm-later',
      name: 'Afternoon Shakeout',
      startDateLocal: '2026-03-15T16:30:00',
      distanceMeters: 4828,
      movingTimeSecs: 1500,
    });
    const amDouble = mkRun({
      id: 'am-double',
      name: 'AM Double',
      startDateLocal: '2026-03-15T07:30:00',
      distanceMeters: 6437,
      movingTimeSecs: 1900,
    });

    const evals = evaluateAllCraftBadges({
      activities: [...dawnRuns, amDouble, laterPm],
      distanceUnit: 'mi',
    });
    const byId = new Map(evals.map((e) => [e.def.id, e]));

    const dawnPatrol = byId.get('dawn_patrol')!;
    expect(dawnPatrol.unlocked).toBe(true);
    expect(dawnPatrol.evidenceBasis).toBe('MULTI_ACTIVITY');
    expect(dawnPatrol.unlockedAtIso).toBe('2026-01-10');
    expect(dawnPatrol.unlockingActivity?.activityId).toBe('dawn-10');
    expect(dawnPatrol.evidenceExplanation).toMatch(/multiple activities/i);
    expect(dawnPatrol.qualifyingActivityCount).toBe(10);
    expect(dawnPatrol.qualifyingActivities.some((r) => r.activityId === 'dawn-10')).toBe(true);

    const bothEnds = byId.get('both_ends')!;
    expect(bothEnds.unlocked).toBe(true);
    expect(bothEnds.evidenceBasis).toBe('MULTI_ACTIVITY');
    expect(bothEnds.qualifyingActivities.map((r) => r.activityId)).toEqual(
      expect.arrayContaining(['am-double', 'pm-later'])
    );

    const sevenStraight = byId.get('seven_straight')!;
    expect(sevenStraight.unlocked).toBe(true);
    expect(sevenStraight.evidenceBasis).toBe('MULTI_ACTIVITY');
    expect(sevenStraight.qualifyingActivities.length).toBeGreaterThanOrEqual(7);

    // Partial in-progress badge populates qualifying sessions before unlock
    const partialEvals = evaluateAllCraftBadges({
      activities: dawnRuns.slice(0, 6),
      distanceUnit: 'mi',
    });
    const partialDawn = partialEvals.find((e) => e.def.id === 'dawn_patrol')!;
    expect(partialDawn.unlocked).toBe(false);
    expect(partialDawn.progressPct).toBe(60);
    expect(partialDawn.qualifyingActivityCount).toBe(6);
    expect(partialDawn.qualifyingActivities.length).toBe(6);
    expect(partialDawn.evidenceExplanation).toMatch(/6 qualifying/i);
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
