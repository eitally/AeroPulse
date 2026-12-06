import { describe, expect, it } from 'vitest';
import {
  computeActivitySplits,
  computeHeadToHeadComparison,
  computePeriodProgressAnalytics,
  computePrior90DayContext,
  computeWorkoutNotables,
  findBestCompareCandidates,
  findPendingUnreviewedActivities,
} from '../src/physiology/workoutReviewAndProgressEngine';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';
import type { SessionCheckInRecord, UnifiedActivity } from '../src/types';

function makeStreamingRun(overrides: Partial<UnifiedActivity> = {}): UnifiedActivity {
  const ds = buildSampleDemoDataset('2026-12-06');
  const base = ds.activities.find((a) => a.streams?.time && a.streams.time.length > 60) || ds.activities[0];
  return {
    ...base,
    id: 'run-a-stream',
    name: 'Threshold 10K Progression',
    startDateLocal: '2026-12-06T07:30:00',
    startDateUtcMs: Date.parse('2026-12-06T15:30:00Z'),
    sportCategory: 'Running',
    distanceMeters: 10000,
    movingTimeSecs: 2450,
    elevationGainMeters: 96,
    avgHr: 162,
    maxHr: 184,
    avgPower: 288,
    normalizedPower: 296,
    avgPaceSecsPerKm: 245,
    gapPaceSecsPerKm: 241,
    trainingLoad: 91,
    ...overrides,
  };
}

describe('workoutReviewAndProgressEngine', () => {
  it('finds unreviewed activities completed within 24h and handles double-days without false exclusion', () => {
    const nowMs = Date.parse('2026-12-06T18:00:00Z');
    const amRun = makeStreamingRun({
      id: 'am-run',
      name: 'AM Easy Loop',
      startDateLocal: '2026-12-06T07:00:00',
      startDateUtcMs: Date.parse('2026-12-06T14:00:00Z'),
      movingTimeSecs: 2400,
    });
    const pmRun = makeStreamingRun({
      id: 'pm-strides',
      name: 'PM Strides',
      startDateLocal: '2026-12-06T16:30:00',
      startDateUtcMs: Date.parse('2026-12-06T16:30:00Z'),
      movingTimeSecs: 1500,
    });
    const staleRun = makeStreamingRun({
      id: 'old-run',
      startDateLocal: '2026-12-04T07:00:00',
      startDateUtcMs: Date.parse('2026-12-04T15:00:00Z'),
      movingTimeSecs: 2400,
    });

    const amCheckInOnly: SessionCheckInRecord[] = [
      {
        id: 'ci-am',
        date: '2026-12-06',
        activityId: 'am-run',
        rpe: 4,
        legFeel: 'FRESH',
        sleepQuality: 4,
        painFlag: false,
        createdAt: '2026-12-06T15:00:00Z',
      },
    ];

    const pending = findPendingUnreviewedActivities(
      [amRun, pmRun, staleRun],
      amCheckInOnly,
      nowMs,
      24
    );
    expect(pending.map((a) => a.id)).toEqual(['pm-strides']);
  });

  it('computes diverging splits from 1Hz streams and HIIT HR-bucket splits when no distance exists', () => {
    const run = makeStreamingRun();
    const mileSplits = computeActivitySplits(run, 'mi');
    expect(mileSplits.length).toBeGreaterThanOrEqual(5);
    expect(mileSplits[0].label).toMatch(/^M1$/);
    expect(typeof mileSplits[0].paceDeltaPct).toBe('number');
    expect(['FASTER', 'SLOWER', 'EVEN']).toContain(mileSplits[0].tone);
    expect(mileSplits[0].gapSecsPerKm).toBeGreaterThan(0);

    const hiit = makeStreamingRun({
      id: 'hiit-no-dist',
      name: 'Garmin HIIT Circuit',
      sportCategory: 'Strength',
      environment: 'INDOOR',
      distanceMeters: 0,
      movingTimeSecs: 1800,
      avgHr: 148,
      avgPower: undefined,
      streams: {
        time: [0, 300, 600, 900, 1200, 1500, 1800],
        heartrate: [120, 145, 165, 138, 170, 142, 132],
      },
    });
    const hiitSplits = computeActivitySplits(hiit, 'mi');
    expect(hiitSplits.length).toBeGreaterThanOrEqual(4);
    expect(hiitSplits[0].label).toMatch(/^B1$/);
  });

  it('computes Load/TSS notables without Smashrun Performance Index and builds clickable 90d context', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const latest = { ...ds.activities[0], id: 'target-run', trainingLoad: 118 };
    const pool = [latest, ...ds.activities.slice(1)];

    const notables = computeWorkoutNotables(latest, pool, 'mi');
    expect(notables.length).toBeGreaterThan(0);
    for (const n of notables) {
      expect(n.label.toLowerCase()).not.toContain('performance index');
    }
    expect(notables.some((n) => n.label.includes('TSS') || n.kind === 'RANK' || n.kind === 'ELEV')).toBe(true);

    const ctx = computePrior90DayContext(latest, pool);
    expect(ctx.points90d.length).toBeGreaterThanOrEqual(2);
    expect(ctx.points90d.some((p) => p.isCurrent && p.activityId === 'target-run')).toBe(true);
    expect(ctx.avgLoad90d).toBeGreaterThan(0);
  });

  it('aligns two activities head-to-head with cumulative ghost delta curve and split-by-split deltas', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const streamingActs = ds.activities.filter((a) => a.sportCategory === 'Running');
    const runA = { ...streamingActs[0], id: 'cmp-a', distanceMeters: 10000, movingTimeSecs: 2400 };
    const runB = {
      ...streamingActs[1],
      id: 'cmp-b',
      distanceMeters: 10200,
      movingTimeSecs: 2550,
      elevationGainMeters: 140,
      avgHr: 168,
    };

    const candidates = findBestCompareCandidates(runA, [runA, runB]);
    expect(candidates.length).toBe(1);

    const cmp = computeHeadToHeadComparison(runA, runB, 'mi');
    expect(cmp.alignedBy).toBe('DISTANCE');
    expect(cmp.commonDistanceMeters).toBe(10000);
    expect(cmp.points.length).toBe(48);
    expect(cmp.summary.elevDeltaMeters).toBe(runA.elevationGainMeters - 140);
    expect(cmp.splitDeltas.length).toBeGreaterThan(0);
  });

  it('computes period progress analytics (Year/Month/Week/All), heatmap buckets, scatter dots, and Road/School PR ladders', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const yearSummary = computePeriodProgressAnalytics(ds.activities, {
      period: 'YEAR',
      year: 2026,
      monthIndex: 11,
      sport: 'Running',
      distanceUnit: 'mi',
      nowMs: Date.parse('2026-12-06T12:00:00Z'),
    });

    expect(yearSummary.activityCount).toBeGreaterThan(0);
    expect(yearSummary.totalLoadTss).toBeGreaterThan(0);
    expect(yearSummary.heatmapRows.length).toBeGreaterThanOrEqual(1);
    expect(yearSummary.heatmapRows[0].cells.length).toBe(24);
    expect(yearSummary.scatterPoints.length).toBeGreaterThan(0);
    expect(yearSummary.personalRecords.some((p) => p.bracketKey === '5k')).toBe(true);

    const schoolPrs = computePeriodProgressAnalytics(ds.activities, {
      period: 'ALL',
      year: 2026,
      monthIndex: 11,
      sport: 'ALL',
      distanceUnit: 'mi',
      schoolMode: true,
    });
    expect(schoolPrs.personalRecords.some((p) => p.label.includes('5K XC'))).toBe(true);
    expect(yearSummary.longestRunActivityId).toBeTruthy();
    expect(yearSummary.longestRunDistanceMeters).toBeGreaterThan(0);
    expect(yearSummary.activeSpanWeeks).toBeGreaterThanOrEqual(1);
  });

  it('interpolates exact split crossing times and normalizes running splitEf by Minetti GAP', () => {
    const hillRun = makeStreamingRun({
      id: 'hill-gap-ef',
      distanceMeters: 2000,
      movingTimeSecs: 500,
      streams: {
        time: [0, 125, 250, 375, 400, 410, 500],
        distance: [0, 500, 1000, 1500, 1600, 1640, 2000],
        altitude: [100, 112, 124, 136, 140, 141, 150],
        heartrate: [155, 155, 155, 155, 155, 155, 155],
        watts: [280, 280, 280, 280, 280, 280, 280],
      },
    });
    const mileSplits = computeActivitySplits(hillRun, 'mi');
    expect(mileSplits.length).toBeGreaterThanOrEqual(2);
    // Target 1609.344m crosses between t=400 (1600m) and t=410 (1640m) -> ~402s (not snapped 410s)
    expect(mileSplits[0].durationSecs).toBeGreaterThanOrEqual(401);
    expect(mileSplits[0].durationSecs).toBeLessThanOrEqual(404);
    expect(mileSplits[0].gapSecsPerKm!).toBeLessThan(mileSplits[0].paceSecsPerKm!);
    const expectedGapEf = Number((((1000 / mileSplits[0].gapSecsPerKm!) * 60) / 155).toFixed(2));
    expect(mileSplits[0].splitEf).toBe(expectedGapEf);
  });

  it('reslices head-to-head comparison curves on zoomRange and spans commonDistance [0..1] across unequal runs', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const streamingActs = ds.activities.filter(
      (a) => a.sportCategory === 'Running' && a.streams?.time && a.streams.time.length > 60
    );
    const runA = { ...streamingActs[0], id: 'uneq-a', subType: 'Road' as const, distanceMeters: 10000, movingTimeSecs: 2400 };
    const roadSimStream = {
      ...(streamingActs[1] || streamingActs[0]),
      id: 'road-sim-stream',
      subType: 'Road' as const,
      distanceMeters: 10300,
      movingTimeSecs: 2500,
    };
    const runBLong = {
      ...(streamingActs[1] || streamingActs[0]),
      id: 'uneq-long-b',
      subType: 'Road' as const,
      distanceMeters: 16000,
      movingTimeSecs: 4000,
    };
    const trailOther = {
      ...(streamingActs[2] || streamingActs[0]),
      id: 'trail-no-stream',
      subType: 'Trail' as const,
      distanceMeters: 10100,
      movingTimeSecs: 2450,
      streams: undefined,
    };

    const ranked = findBestCompareCandidates(runA, [runA, trailOther, roadSimStream]);
    expect(ranked[0].activity.id).toBe('road-sim-stream');

    const zoomed = computeHeadToHeadComparison(runA, runBLong, 'mi', [0.25, 0.75], 96);
    expect(zoomed.points.length).toBe(96);
    expect(zoomed.points[0].frac).toBeCloseTo(0.25, 3);
    expect(zoomed.points[95].frac).toBeCloseTo(0.75, 3);
    expect(zoomed.splitDeltas[0].startFrac).toBe(0);
    expect(zoomed.splitDeltas[zoomed.splitDeltas.length - 1].endFrac).toBeCloseTo(1, 2);
  });

  it('guards officialRaceData FAT times per exact bracket, admits >45s 800m stream efforts, and blocks short PR inflation', () => {
    const stepTime: number[] = [];
    const stepDist: number[] = [];
    for (let s = 0; s <= 1200; s++) {
      stepTime.push(s);
      stepDist.push(s * 5.4); // 5.4 m/s -> 800m in ~148s (~2:28)
    }
    const fiveKRace = makeStreamingRun({
      id: 'official-5k-race',
      name: 'Conference 5K',
      distanceMeters: 5000,
      movingTimeSecs: 990,
      startDateLocal: '2026-10-12T09:00:00',
      officialRaceData: {
        platform: 'Athletic.net',
        meetName: 'Conference 5K',
        eventLabel: '5000m',
        eventDistanceMeters: 5000,
        fatTimeSecs: 990.42,
        displayFatTime: '16:30.42',
        trackType: 'OUTDOOR_400M',
        lapSplitsSecs: [196, 198, 199, 200, 197.42],
        vdotScore: 61,
        includeWarmupCooldown: false,
      },
      streams: {
        time: stepTime,
        distance: stepDist,
      },
    });
    // 20,300m is < 99% of 21,097.5m (20,886.5m) -> must NOT qualify for Half Marathon PR
    const shortHm = makeStreamingRun({
      id: 'short-hm-test',
      distanceMeters: 20300,
      movingTimeSecs: 4900,
      startDateLocal: '2026-11-01T08:00:00',
      streams: undefined,
    });

    const prs = computePeriodProgressAnalytics([fiveKRace, shortHm], {
      period: 'ALL',
      year: 2026,
      monthIndex: 11,
      sport: 'Running',
      distanceUnit: 'mi',
      schoolMode: true,
    });

    const row800 = prs.personalRecords.find((r) => r.bracketKey === '800m');
    expect(row800).toBeDefined();
    expect(row800!.displayTime).toBe('2:28');
    // Official FAT string applies to 5K, NOT bled onto 800m or 1600m
    const row1600 = prs.personalRecords.find((r) => r.bracketKey === '1600m');
    expect(row1600).toBeDefined();
    expect(row1600!.displayTime).not.toBe('16:30.42');
    const row5k = prs.personalRecords.find((r) => r.bracketKey === '5k');
    expect(row5k?.displayTime).toBe('16:30.42');

    const roadPrs = computePeriodProgressAnalytics([fiveKRace, shortHm], {
      period: 'ALL',
      year: 2026,
      monthIndex: 11,
      sport: 'Running',
      distanceUnit: 'mi',
      schoolMode: false,
    });
    expect(roadPrs.personalRecords.some((r) => r.bracketKey === 'hm')).toBe(false);
    const mi1 = roadPrs.personalRecords.find((r) => r.bracketKey === '1mi');
    expect(mi1).toBeDefined();
    // Direct unit-pace formatting matches stopwatch display without /km double-rounding drift
    expect(mi1!.displayPace).toBe(`${mi1!.displayTime} /mi`);
  });
});
