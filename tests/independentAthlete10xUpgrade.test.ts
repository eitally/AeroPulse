import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { formatHumanReadableStepLine } from '../src/utils/workoutParser';
import { buildEmpiricalMmpSummary, computeSlidingWindowPeaks } from '../src/physiology/mmpCurves';
import { evaluateOrthopedicInterference } from '../src/physiology/orthopedicEngine';
import { buildTrackReadinessMorphedPrescription } from '../src/physiology/trackReadinessMorphEngine';
import { evaluateRollingTrainingProductivity } from '../src/physiology/trainingProductivityEngine';
import { computeTrackEnvironmentSplitAdjustment } from '../src/physiology/trackEnvironmentPhysics';
import {
  formatOptimalTunnelLabel,
  formatOrthoChannelLabel,
  formatReadinessMetricLabel,
  formatSystemBucketLabel,
  formatVerdictLabel,
} from '../src/utils/plainLanguage';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';

const ROOT = path.resolve(__dirname, '..');

describe('Independent Athlete 10x Upgrade (Waves 1-3)', () => {
  it('resolves bare cycling % to Watts and running % Pace to readable min/mi targets', () => {
    const bikeLine = formatHumanReadableStepLine('- 48m 68-72% Z2 Endurance Spin', 'Cycling', 228, 'mi', 285);
    expect(bikeLine).toContain('194–205W');
    expect(bikeLine).not.toContain('68-72%');

    const runLine = formatHumanReadableStepLine('- 6m 98% Pace Threshold Cruise', 'Running', 228, 'mi', 285);
    expect(runLine).toContain('/mi');
    expect(runLine).not.toContain('98% Pace');
  });

  it('infers 0.2Hz stream sample step and keeps Critical Speed anchored against calibrated LT2', () => {
    // 0.2Hz stream (1 sample every 5s) lasting 200s (40 samples) at constant 250W
    const watts = Array.from({ length: 40 }, () => 250);
    const peaks = computeSlidingWindowPeaks(watts, [5, 60, 120, 300], 5);
    expect(peaks.find((p) => p.durationSecs === 5)?.bestValue).toBe(250);
    expect(peaks.find((p) => p.durationSecs === 120)?.bestValue).toBe(250);
    // 300s window exceeds 200s stream duration -> must not be falsely satisfied
    expect(peaks.find((p) => p.durationSecs === 300)).toBeUndefined();

    const demo = buildSampleDemoDataset();
    const summary = buildEmpiricalMmpSummary(demo.activities, new Map(), demo.athleteProfile);
    // Calibrated LT2 is 228s/km (~6:07/mi); CS must be faster or close to LT2, never 7:21/mi!
    expect(summary.criticalPaceSecsPerKm).not.toBeNull();
    expect(summary.criticalPaceSecsPerKm!).toBeGreaterThan(180);
    expect(summary.criticalPaceSecsPerKm!).toBeLessThanOrEqual(228);
  });

  it('computes step-accurate Z2 bike swap TSS instead of inflating to 95% of planned run TSS', () => {
    const demo = buildSampleDemoDataset();
    const todayIso = demo.wellnessDays[demo.wellnessDays.length - 1].date;
    const summary = evaluateOrthopedicInterference(
      demo.activities,
      demo.athleteProfile,
      demo.plannedEvents,
      todayIso
    );
    // 70m Z2 endurance spin (12m 58% + 48m 70% + 10m 54%) should be ~50-60 TSS, not 74 TSS
    expect(summary.suggestedBikeTss).toBeGreaterThanOrEqual(45);
    expect(summary.suggestedBikeTss).toBeLessThanOrEqual(64);
  });

  it('preserves road minute-based tempo structure instead of misreading 6m as 6 meters', () => {
    const demo = buildSampleDemoDataset();
    const todayIso = demo.wellnessDays[demo.wellnessDays.length - 1].date;
    const ortho = evaluateOrthopedicInterference(
      demo.activities,
      demo.athleteProfile,
      demo.plannedEvents,
      todayIso
    );
    const morph = buildTrackReadinessMorphedPrescription({
      mode: 'CAUTION_PIVOT',
      baselineTitle: '4 x 6m Threshold Tempo + 2m Float',
      baselineSyntax:
        'Warmup\n- 12m 68% Pace\n\nMain Set 4x\n- 6m 98% Pace\n- 2m 70% Pace\n\nCooldown\n- 10m 65% Pace',
      athleteProfile: demo.athleteProfile,
      orthopedicSummary: ortho,
      distanceUnit: 'mi',
    });
    // Must infer ~1600m cruise equivalent (not 200m from misreading "6m" as 6 meters or default 800m)
    expect(morph.title).toMatch(/1600m|1200m|2000m/);
    expect(morph.title).not.toContain('200m');
  });

  it('prioritizes Polarized Z2 base over neuromuscular surges when Polarization Deficit is triggered', () => {
    const demo = buildSampleDemoDataset();
    const today = demo.wellnessDays[demo.wellnessDays.length - 1].date;
    const prod = evaluateRollingTrainingProductivity({
      activities: demo.activities,
      wellnessDays: demo.wellnessDays,
      athleteProfile: demo.athleteProfile,
      distanceUnit: 'mi',
      asOfDateIso: today,
    });
    expect(prod.verdict).toBe('POLARIZATION_DEFICIT');
    expect(prod.gapPrescription.primaryDeficit).toBe('LOW_AEROBIC');
  });

  it('computes Hadley heat/dewpoint + altitude split adjustment and triggers Heat Abort >180', () => {
    const cool = computeTrackEnvironmentSplitAdjustment({
      baseTargetSplitSecs: 91.2,
      repDistanceMeters: 400,
      zoneCode: 'T',
      isIntervalSession: false,
      environment: { lane: 1, facility: 'OUTDOOR_400M', airTempF: 55, dewPointF: 42, altitudeMeters: 0 },
    });
    expect(cool.heatSlowdownPct).toBe(0);
    expect(cool.heatAbortTriggered).toBe(false);

    const humid = computeTrackEnvironmentSplitAdjustment({
      baseTargetSplitSecs: 91.2,
      repDistanceMeters: 400,
      zoneCode: 'T',
      isIntervalSession: false,
      environment: { lane: 1, facility: 'OUTDOOR_400M', airTempF: 84, dewPointF: 71, altitudeMeters: 0 },
    });
    expect(humid.heatSlowdownPct).toBeGreaterThan(3);
    expect(humid.adjustedTargetSplitSecs).toBeGreaterThan(94);

    const extreme = computeTrackEnvironmentSplitAdjustment({
      baseTargetSplitSecs: 91.2,
      repDistanceMeters: 400,
      zoneCode: 'T',
      isIntervalSession: false,
      environment: { lane: 1, facility: 'OUTDOOR_400M', airTempF: 105, dewPointF: 78, altitudeMeters: 0 },
    });
    expect(extreme.heatAbortTriggered).toBe(true);
  });

  it('provides complete Plain-English vs Pro-Lab label translations', () => {
    expect(formatVerdictLabel('Polarization Deficit', true)).toBe('Too Much Medium-Hard Effort');
    expect(formatVerdictLabel('Polarization Deficit', false)).toBe('Polarization Deficit');
    expect(formatOptimalTunnelLabel(true)).toBe('Healthy Weekly Range');
    expect(formatSystemBucketLabel('LOW_AEROBIC', true)).toBe('Easy Endurance (Z1–Z2)');
    expect(formatSystemBucketLabel('NEUROMUSCULAR', false)).toBe('Neuromuscular');
    expect(formatReadinessMetricLabel('CTL', true)).toBe('Fitness');
    expect(formatOrthoChannelLabel(2, true)).toContain('Leg & Joint Impact');
  });

  it('produces real progressive 45-day adaptation trends in sample demo telemetry', () => {
    const demo = buildSampleDemoDataset();
    const first = demo.wellnessDays[0];
    const last = demo.wellnessDays[demo.wellnessDays.length - 1];
    expect(last.vo2MaxRunning || 0).toBeGreaterThan(first.vo2MaxRunning || 0);
    expect(last.runEftp || 0).toBeGreaterThan(first.runEftp || 0);
    expect(last.rideEftp || 0).toBeGreaterThan(first.rideEftp || 0);
    expect(last.hrvBaseline7d).toBeGreaterThan(first.hrvBaseline7d);
  });

  it('enforces AI clean-room, credential hygiene, solo Plans hygiene, and U18 minor DOB lock invariants', () => {
    const useCoachChatSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useCoachChat.ts'), 'utf8');
    expect(useCoachChatSrc).not.toContain("activeProviders: ['Garmin']");
    expect(useCoachChatSrc).toContain('localDateIso');
    expect(useCoachChatSrc).toContain('latestWellness');

    const dataSourcesSrc = fs.readFileSync(path.join(ROOT, 'src/components/DataSourcesModal.tsx'), 'utf8');
    expect(dataSourcesSrc).not.toContain("setItem('aeropulse_strava_client_secret'");

    const connectorsSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useTelemetryConnectors.ts'), 'utf8');
    expect(connectorsSrc).not.toContain("setItem('aeropulse_strava_client_secret'");

    const authGateSrc = fs.readFileSync(path.join(ROOT, 'src/components/StravaAuthGate.tsx'), 'utf8');
    expect(authGateSrc).not.toContain("setItem('aeropulse_strava_client_secret'");

    const athleteStateRouterSrc = fs.readFileSync(path.join(ROOT, 'server/routers/athleteStateRouter.ts'), 'utf8');
    expect(athleteStateRouterSrc).toContain('existingBirthMonthYear: base.athleteProfile.birthMonthYear');

    const profileSrc = fs.readFileSync(path.join(ROOT, 'src/components/AthleteProfileModal.tsx'), 'utf8');
    expect(profileSrc).toContain('primarySport');
    expect(profileSrc).toContain('Running Pace & 400m Track Splits');
    expect(profileSrc).toContain('disabled={isPersistedMinorDobLocked}');

    const goalsSrc = fs.readFileSync(path.join(ROOT, 'src/components/GoalsView.tsx'), 'utf8');
    expect(goalsSrc).toContain('Race &amp; Fueling Simulator');
    expect(goalsSrc).toContain('Gear Closet');
  });
});
