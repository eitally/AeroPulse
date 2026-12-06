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
  });
});
