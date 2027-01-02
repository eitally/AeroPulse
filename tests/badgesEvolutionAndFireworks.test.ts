import { beforeEach, describe, expect, it } from 'vitest';
import {
  CRAFT_BADGES_CATALOG,
  CRAFT_BADGE_TIER_LABELS,
  evaluateAllCraftBadges,
  getBadgesEarnedOnActivity,
} from '../src/physiology/craftBadgesEngine';
import {
  MAX_PINNED_QUEST_BADGES,
  MAX_SIGNATURE_BADGES,
  detectNewBadgeUnlocks,
  markBadgeTiersSeen,
  readPinnedQuestBadgeIds,
  readSignatureBadgeIds,
  togglePinnedQuestBadgeId,
  toggleSignatureBadgeId,
} from '../src/utils/badgeShowcaseStorage';
import type { UnifiedActivity } from '../src/types';

function mkRun(
  overrides: Partial<UnifiedActivity> & { id: string; startDateLocal: string }
): UnifiedActivity {
  return {
    sourceBadges: ['Garmin'],
    name: 'Steady Run',
    sportCategory: 'Running',
    subType: 'Road',
    environment: 'OUTDOOR',
    distanceMeters: 8047,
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

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe('Badges 2.0 · Breakthroughs & PRs, 4-Tier Evolution & Fireworks Detection', () => {
  beforeEach(() => {
    const store = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: store,
      configurable: true,
      writable: true,
    });
  });

  it('defines 12 BREAKTHROUGHS_PRS badges with distinct Pokémon-style tier labels', () => {
    const prs = CRAFT_BADGES_CATALOG.filter((b) => b.category === 'BREAKTHROUGHS_PRS');
    expect(prs).toHaveLength(12);
    expect(prs.map((b) => b.id)).toEqual([
      'pr_mile',
      'pr_5k',
      'pr_10k',
      'pr_half',
      'pr_marathon',
      'pr_ultra',
      'pr_speed_track',
      'pr_lt2_climber',
      'pr_eftp_ceiling',
      'pr_ef_peak',
      'pr_durability_iron',
      'pr_comeback_best',
    ]);
    expect(CRAFT_BADGE_TIER_LABELS[1]).toBe('Base');
    expect(CRAFT_BADGE_TIER_LABELS[2]).toBe('Silver');
    expect(CRAFT_BADGE_TIER_LABELS[3]).toBe('Gold');
    expect(CRAFT_BADGE_TIER_LABELS[4]).toBe('Platinum');
    expect(CRAFT_BADGE_TIER_LABELS[5]).toBe('Obsidian');
  });

  it('unlocks PR & physiological Breakthrough badges with plain-language Age-Graded labels & race links', () => {
    const currentYear = new Date().getFullYear();
    const yStr = String(currentYear);
    const acts: UnifiedActivity[] = [
      mkRun({
        id: 'act_5k_pr',
        name: 'Track 5K Time Trial',
        startDateLocal: `${yStr}-04-12T08:00:00`,
        distanceMeters: 5000,
        movingTimeSecs: 1095,
        efficiencyFactor: 1.56,
        avgHr: 168,
        maxHr: 184,
        quickLog: {
          rpe: 9,
          feelRating: 'STRONG',
          isRace: true,
          raceEventName: 'Green Lake Spring 5K',
          officialResultUrl: 'https://www.athletic.net/CrossCountry/meet/12345',
          officialPlaceFinish: '2nd OA',
          loggedAt: `${yStr}-04-12T09:00:00Z`,
        },
      }),
      mkRun({
        id: 'act_mile_pr',
        name: 'Evening Mile',
        startDateLocal: `${yStr}-04-18T18:00:00`,
        distanceMeters: 1609,
        movingTimeSecs: 318,
      }),
      mkRun({
        id: 'act_half_pr',
        name: 'Spring Half',
        startDateLocal: `${yStr}-05-03T07:30:00`,
        distanceMeters: 21098,
        movingTimeSecs: 5100,
      }),
      mkRun({
        id: 'act_ultra',
        name: '50K Trail',
        startDateLocal: `${yStr}-06-01T06:00:00`,
        distanceMeters: 50200,
        movingTimeSecs: 18200,
      }),
      mkRun({
        id: 'act_durability',
        name: 'Long Steady',
        startDateLocal: `${yStr}-05-20T07:00:00`,
        distanceMeters: 16093,
        movingTimeSecs: 4200,
        aerobicDecouplingPct: 1.1,
        efficiencyFactor: 1.48,
      }),
      {
        ...mkRun({
          id: 'act_bike_ftp',
          name: 'FTP Test Ride',
          startDateLocal: `${yStr}-05-22T17:00:00`,
          sportCategory: 'Cycling',
          distanceMeters: 30000,
          movingTimeSecs: 3600,
          normalizedPower: 310,
          avgPower: 295,
        }),
      },
      mkRun({
        id: 'act_track_400',
        name: '400m Repeats',
        startDateLocal: `${yStr}-05-25T08:00:00`,
        distanceMeters: 400,
        movingTimeSecs: 62,
        subType: 'Track',
      }),
    ];

    const evals = evaluateAllCraftBadges({
      activities: acts,
      distanceUnit: 'mi',
      athleteProfile: {
        name: 'Elliot',
        primarySport: 'Running',
        thresholdPaceSecsPerKm: 235,
      } as never,
    });
    const byId = new Map(evals.map((e) => [e.def.id, e]));

    expect(byId.get('pr_mile')?.unlocked).toBe(true);
    expect(byId.get('pr_5k')?.unlocked).toBe(true);
    expect(byId.get('pr_half')?.unlocked).toBe(true);
    expect(byId.get('pr_ultra')?.unlocked).toBe(true);
    expect(byId.get('pr_speed_track')?.unlocked).toBe(true);
    expect(byId.get('pr_lt2_climber')?.unlocked).toBe(true);
    expect(byId.get('pr_eftp_ceiling')?.unlocked).toBe(true);
    expect(byId.get('pr_ef_peak')?.unlocked).toBe(true);
    expect(byId.get('pr_durability_iron')?.unlocked).toBe(true);
    expect(byId.get('pr_comeback_best')?.unlocked).toBe(true);

    // Current-year season seal fires on activities from the current year
    expect(byId.get('pr_5k')?.earnedCurrentYear).toBe(true);
    expect(byId.get('pr_5k')?.tier).toBeGreaterThanOrEqual(1);
    expect(byId.get('pr_5k')?.evidenceSummary).not.toMatch(/\bWMA\b/);
    expect(byId.get('pr_5k')?.raceName).toBe('Green Lake Spring 5K');
    expect(byId.get('pr_5k')?.officialPlaceFinish).toBe('2nd OA');
    expect(byId.get('pr_5k')?.officialResultsUrl).toBe(
      'https://www.athletic.net/CrossCountry/meet/12345'
    );
    expect(byId.get('age_graded_peak')?.evidenceSummary).not.toMatch(/\bWMA\b/);

    // Activity stamps return PR badges unlocked on that specific activity
    const stamps = getBadgesEarnedOnActivity('act_5k_pr', evals);
    expect(stamps.some((s) => s.def.id === 'pr_5k')).toBe(true);
  });

  it('caps Signature Trophy Case at 4 and Pinned Active Quests at 3', () => {
    for (const id of ['b1', 'b2', 'b3', 'b4', 'b5']) {
      toggleSignatureBadgeId(id);
    }
    expect(readSignatureBadgeIds()).toHaveLength(MAX_SIGNATURE_BADGES);
    expect(readSignatureBadgeIds()).toEqual(['b2', 'b3', 'b4', 'b5']);

    // Toggling existing removes it
    toggleSignatureBadgeId('b3');
    expect(readSignatureBadgeIds()).toEqual(['b2', 'b4', 'b5']);

    for (const id of ['q1', 'q2', 'q3', 'q4']) {
      togglePinnedQuestBadgeId(id);
    }
    expect(readPinnedQuestBadgeIds()).toHaveLength(MAX_PINNED_QUEST_BADGES);
    expect(readPinnedQuestBadgeIds()).toEqual(['q2', 'q3', 'q4']);
  });

  it('silently seeds old legacy unlocks on Day 1, celebrates fresh <=48h unlocks, and diffs TIER_UP', () => {
    const oldDate = '2024-03-10T08:00:00';
    const baseEvals = evaluateAllCraftBadges({
      activities: [mkRun({ id: 'old_1', startDateLocal: oldDate, distanceMeters: 5000 })],
    });
    const nowMs = Date.parse('2026-06-15T12:00:00Z');

    // First run with only legacy 2024 runs -> zero fireworks blasted, baseline silently saved
    const first = detectNewBadgeUnlocks(baseEvals, nowMs);
    expect(first).toEqual([]);

    // Now a fresh run arrives within 48h -> triggers NEW_BADGE fireworks
    const freshEvals = evaluateAllCraftBadges({
      activities: [
        mkRun({ id: 'old_1', startDateLocal: oldDate, distanceMeters: 5000 }),
        mkRun({
          id: 'fresh_1',
          startDateLocal: '2026-06-15T07:00:00',
          distanceMeters: 10000,
          movingTimeSecs: 2600,
        }),
      ],
    });
    const second = detectNewBadgeUnlocks(freshEvals, nowMs);
    expect(second.length).toBeGreaterThan(0);
    expect(second.some((item) => item.kind === 'NEW_BADGE')).toBe(true);

    // Mark current seen, then simulate a TIER_UP on an existing badge
    markBadgeTiersSeen(freshEvals);
    const boosted = freshEvals.map((ev) =>
      ev.def.id === 'first_5k'
        ? { ...ev, unlocked: true, tier: Math.min(5, (ev.tier || 1) + 1) as 1 | 2 | 3 | 4 | 5 }
        : ev
    );
    const third = detectNewBadgeUnlocks(boosted, nowMs);
    expect(third.some((item) => item.badge.def.id === 'first_5k' && item.kind === 'TIER_UP')).toBe(true);
  });
});
