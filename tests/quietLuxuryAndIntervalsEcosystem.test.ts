import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  computePlannedEventFuelCue,
  computeSessionFuelPlan,
} from '../src/physiology/sessionFuelingEngine';
import {
  buildPrescriptionAdaptationReceipt,
  scaleBlocksToTimeBudget,
} from '../src/physiology/prescriptionScalingEngine';
import {
  evaluateActivityExecution,
  isSteadySessionForWholeDrift,
} from '../src/physiology/workoutExecutionEngine';
import { parseSyntaxToEditableBlocks } from '../src/components/today/TodayWorkoutBlockEditor';
import {
  PAGE_FIELD_GUIDE_STEPS,
  type FieldGuidePageId,
} from '../src/components/ui/pageFieldGuideConfig';
import {
  getOnboardingTourStorageKey,
  getPageFieldGuideStorageKey,
} from '../src/components/ui/OnboardingTooltipTour';
import { CustomChartsView } from '../src/components/CustomChartsView';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';
import { getLocalDateIso } from '../src/physiology/stravaLoadCalibration';

describe('Quiet-Luxury Inline Field Guides & Intervals.icu Ecosystem Engines', () => {
  it('defines 5 spatially anchored, actionable inline guide callouts for every core page', () => {
    const pages: FieldGuidePageId[] = [
      'today',
      'activities',
      'calendar',
      'progress',
      'plans',
      'settings',
    ];
    for (const page of pages) {
      const steps = PAGE_FIELD_GUIDE_STEPS[page];
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(steps.length).toBeLessThanOrEqual(6);
      for (const step of steps) {
        expect(step.anchorSelector).toContain('data-tour-anchor=');
        expect(step.title.length).toBeGreaterThan(8);
        expect(step.body.length).toBeGreaterThan(30);
      }
      expect(getPageFieldGuideStorageKey(page)).toBe(`meetready_page_guide_seen_v2_${page}`);
    }
    expect(getOnboardingTourStorageKey('ATHLETE')).toBe('meetready_inline_tour_seen_v1_athlete');
  });

  it('computes SafeSport-safe Hexis-style carb coding and intra-session fueling with thermal adjustment', () => {
    const thresholdBlocks = parseSyntaxToEditableBlocks(
      'Warmup\n- 12m 68% Pace\n\nMain Set 4x\n- 6m 98% Pace\n- 2m 70% Pace\n\nCooldown\n- 10m 65% Pace'
    );
    const coolPlan = computeSessionFuelPlan({
      sport: 'Running',
      blocks: thresholdBlocks,
      yesterdayLoadTss: 55,
      tomorrowPlannedLoadTss: 44,
      isHotWeather: false,
    });
    expect(coolPlan.tier).toBe('HIGH');
    expect(coolPlan.tierLabel).toBe('High Carb');
    expect(coolPlan.inSessionLine).toContain('25–30 g/hr carbs');
    expect(coolPlan.inSessionLine).toContain('500 mL/hr');

    const hotPlan = computeSessionFuelPlan({
      sport: 'Running',
      blocks: thresholdBlocks,
      isHotWeather: true,
    });
    expect(hotPlan.inSessionLine).toContain('700 mL/hr');
    expect(hotPlan.inSessionLine).toContain('700 mg Na+');

    const shortEasyBlocks = parseSyntaxToEditableBlocks('Main Set\n- 35m 70% Pace');
    const basePlan = computeSessionFuelPlan({
      sport: 'Running',
      blocks: shortEasyBlocks,
      yesterdayLoadTss: 40,
      tomorrowPlannedLoadTss: 45,
    });
    expect(basePlan.tier).toBe('BASELINE');
    expect(basePlan.tierLabel).toBe('Baseline Carb');

    const longCue = computePlannedEventFuelCue({
      id: 'lr-1',
      date: '2026-12-12',
      name: 'Progressive Endurance Long Run (90m)',
      sportCategory: 'Running',
      environmentPreference: 'OUTDOOR',
      description: '',
      plannedLoad: 105,
      plannedDurationSecs: 5400,
      targetZoneSummary: 'Z2–Z3',
      workoutSyntax: '',
    });
    expect(longCue).toContain('High Carb');
  });

  it('scales Today workout blocks cleanly to JOIN-style Time-Fit budgets and builds IntervalCoach rationale', () => {
    const baseBlocks = parseSyntaxToEditableBlocks(
      'Warmup\n- 12m 68% Pace\n\nMain Set 4x\n- 6m 98% Pace\n- 2m 70% Pace\n\nCooldown\n- 10m 65% Pace'
    );
    const baseTotal = baseBlocks.reduce((s, b) => s + b.mins, 0);
    expect(baseTotal).toBe(54);

    const scaled45 = scaleBlocksToTimeBudget(baseBlocks, 45);
    const total45 = scaled45.reduce((s, b) => s + b.mins, 0);
    expect(total45).toBe(45);
    expect(scaled45.some((b) => b.type === 'z4')).toBe(true);

    const receipt = buildPrescriptionAdaptationReceipt({
      baseBlocks,
      activeBlocks: scaled45,
      baseTitle: '4 x 6m Threshold Tempo',
      prescribedRunTitle: '4 x 6m Threshold Tempo',
      timeBudget: 45,
      loadedBikeAlternative: false,
      shouldOfferBikeAlternative: false,
      impactAcwr: 1.05,
      readinessScore: 88,
      isHotWeather: false,
    });
    expect(receipt.isAdapted).toBe(true);
    expect(receipt.trigger).toBe('TIME_FIT');
    expect(receipt.whyReason).toContain('45m window');
  });

  it('scores scheduled Plan execution vs intrinsic unscheduled Exec and gates whole-session Drift %', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);
    const baseRun = ds.activities.find((a) => a.sportCategory === 'Running')!;
    const matchedPlan = ds.plannedEvents.find(
      (p) => p.date === baseRun.startDateLocal.slice(0, 10)
    );

    const scheduledEval = evaluateActivityExecution(baseRun, matchedPlan || ds.plannedEvents[0]);
    expect(scheduledEval.mode).toBe('PLAN');
    expect(scheduledEval.score).toBeGreaterThanOrEqual(35);
    expect(scheduledEval.score).toBeLessThanOrEqual(99);
    expect(scheduledEval.badgeLabel).toContain('% Plan ·');

    const unscheduledEval = evaluateActivityExecution(baseRun, null);
    expect(unscheduledEval.mode).toBe('EXEC');
    expect(unscheduledEval.badgeLabel).toContain('% Exec ·');

    const trackIntervals = {
      ...baseRun,
      name: '5 x 1600m Cruise Threshold @ LT2',
      variabilityIndex: 1.12,
      aerobicDecouplingPct: 2.9,
    };
    expect(isSteadySessionForWholeDrift(trackIntervals)).toBe(false);
  });

  it('shields Body Weight from CustomChartsView when safeSportHideWeight is active', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);

    const adultHtml = renderToStaticMarkup(
      React.createElement(CustomChartsView, {
        activities: ds.activities,
        wellnessDays: ds.wellnessDays,
        distanceUnit: 'mi',
        safeSportHideWeight: false,
        onOpenCoachWithPrompt: () => {},
      })
    );
    expect(adultHtml).toContain('Body Weight');

    const youthHtml = renderToStaticMarkup(
      React.createElement(CustomChartsView, {
        activities: ds.activities,
        wellnessDays: ds.wellnessDays,
        distanceUnit: 'mi',
        safeSportHideWeight: true,
        onOpenCoachWithPrompt: () => {},
      })
    );
    expect(youthHtml).not.toContain('Body Weight');
  });
});
