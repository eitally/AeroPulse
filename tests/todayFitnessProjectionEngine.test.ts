import { describe, expect, it } from 'vitest';
import {
  buildTodayFitnessProjectionSeries,
  classifyRampRateGuardrail,
  getCanonicalFormZone,
} from '../src/physiology/todayFitnessProjectionEngine';
import type { PlannedWorkoutEvent, UnifiedWellnessDay } from '../src/types';

function makeWellnessSeries(days: number, startCtl = 40, startAtl = 38): UnifiedWellnessDay[] {
  const out: UnifiedWellnessDay[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(2026, 10, 22 + i, 12, 0, 0));
    const date = dt.toISOString().slice(0, 10);
    const wave = Math.sin(i / 4) * 3.5;
    out.push({
      date,
      ctl: Number((startCtl + wave * 0.4).toFixed(1)),
      atl: Number((startAtl + wave).toFixed(1)),
      tsb: Number((startCtl + wave * 0.4 - (startAtl + wave)).toFixed(1)),
      rampRate: 0.7,
      dailyLoad: i % 3 === 0 ? 78 : 34,
      restingHR: 48,
      hrvRMSSD: 66 + (i % 9),
      hrvBaseline7d: 70,
      sleepSecs: 28800,
      sleepScore: 86,
      weightKg: 68,
      readinessStatus: 'Optimal',
    });
  }
  return out;
}

describe('todayFitnessProjectionEngine', () => {
  it('uses tight 5-step auto-scaling around CTL/ATL instead of wasting 10..70 dead band', () => {
    const wellness = makeWellnessSeries(42, 40.5, 39.0);
    const res = buildTodayFitnessProjectionSeries({
      wellnessDays: wellness,
      rangeDays: 42,
      forecastDays: 7,
      anchorCtl: 40.5,
      anchorAtl: 36.2,
    });
    expect(res.minLoad).toBeGreaterThanOrEqual(25);
    expect(res.maxLoad).toBeLessThanOrEqual(55);
    expect(res.maxLoad - res.minLoad).toBeLessThanOrEqual(30);
    expect(res.todayIndex).toBe(41);
    expect(res.points[res.todayIndex].isToday).toBe(true);
    // No planned future workouts -> does not fabricate crashing 0-TSS decay!
    expect(res.points.filter((p) => p.isProjected)).toHaveLength(0);
  });

  it('projects forward Banister taper into Fresh zone on Race Day', () => {
    const wellness = makeWellnessSeries(42, 40.5, 36.2);
    const lastIso = wellness[wellness.length - 1].date;
    const raceIso = new Date(Date.parse(`${lastIso}T12:00:00Z`) + 6 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const planned: PlannedWorkoutEvent[] = [
      {
        id: 'p1',
        date: new Date(Date.parse(`${lastIso}T12:00:00Z`) + 1 * 86_400_000).toISOString().slice(0, 10),
        name: 'Easy Shakeout',
        sportCategory: 'Running',
        environmentPreference: 'OUTDOOR',
        plannedDurationSecs: 1800,
        plannedLoad: 24,
        workoutSyntax: '30m Z2',
        targetZoneSummary: 'Z2 Aerobic',
        description: 'Easy',
      },
      {
        id: 'p2',
        date: raceIso,
        name: 'BVAL League 5K',
        sportCategory: 'Running',
        environmentPreference: 'OUTDOOR',
        plannedDurationSecs: 1200,
        plannedLoad: 65,
        workoutSyntax: '5K Race',
        targetZoneSummary: 'Race Pace',
        description: 'Race',
        meetPriorityTier: 'CHAMPIONSHIP_A',
      },
    ];

    const res = buildTodayFitnessProjectionSeries({
      wellnessDays: wellness,
      plannedEvents: planned,
      rangeDays: 42,
      forecastDays: 7,
      nextRace: { title: 'BVAL League 5K', dateIso: raceIso, days: 6 },
      anchorCtl: 40.5,
      anchorAtl: 36.2,
    });

    expect(res.hasPlannedForecast).toBe(true);
    expect(res.raceIndex).not.toBeNull();
    expect(res.raceDayForecast).not.toBeNull();
    expect(res.raceDayForecast!.projectedTsb).toBeGreaterThan(5);
    expect(res.raceDayForecast!.formZone.id).toBe('FRESH');
  });

  it('classifies canonical 5-zone Form thresholds and 4-state ramp guardrail', () => {
    expect(getCanonicalFormZone(22).id).toBe('TRANSITION');
    expect(getCanonicalFormZone(9).id).toBe('FRESH');
    expect(getCanonicalFormZone(4.3).id).toBe('GREY');
    expect(getCanonicalFormZone(-18).id).toBe('OPTIMAL');
    expect(getCanonicalFormZone(-35).id).toBe('HIGH_RISK');

    expect(classifyRampRateGuardrail(8.5).status).toBe('HIGH_RISK');
    expect(classifyRampRateGuardrail(4.0).status).toBe('OPTIMAL');
    expect(classifyRampRateGuardrail(0.7).status).toBe('STEADY');
    expect(classifyRampRateGuardrail(-2.0, 6).status).toBe('TAPER');
    expect(classifyRampRateGuardrail(-2.0, 30).status).toBe('DETRAINING');
  });
});
