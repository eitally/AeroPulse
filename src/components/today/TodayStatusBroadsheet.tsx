import React, { useMemo, useState } from 'react';
import { ReadinessDualArcDial, computeLegFreshnessPct } from './ReadinessDualArcDial';
import { STANDARD_ZONE_COLORS } from '../../physiology/zoneColors';
import {
  classifyActivityGarminLoad,
  GARMIN_LOAD_FOCUS_META,
  type GarminLoadFocus,
} from '../../physiology/garminLoadFocus';
import { formatPace } from '../../utils/formatters';
import { computeAthleteRacePredictions } from '../../physiology/athleteRacePredictorEngine';
import type {
  AthleteProfile,
  DistanceUnit,
  OrthopedicLoadSummary,
  StudentAthleteGuardrailResult,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import type { TrainingProductivitySummary } from '../../physiology/trainingProductivityEngine';

export interface TodayStatusBroadsheetProps {
  productivity: TrainingProductivitySummary;
  orthopedicSummary: OrthopedicLoadSummary | null;
  studentGuardrail: StudentAthleteGuardrailResult | null;
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  sectionMode?: 'ALL' | 'READINESS_ONLY' | 'SECONDARY_ONLY';
  onOpenDataSources?: () => void;
  onOpenProfile?: () => void;
}

/**
 * Editorial, flat-hairline 3-column Today Status Broadsheet.
 * Zero nested inset boxes, zero pastel badge spam, neutral monochrome numerals,
 * interactive 42d PMC scrub, Same-Polarity Readiness Rings, and standardized Z1–Z6 zone mix.
 */
export const TodayStatusBroadsheet: React.FC<TodayStatusBroadsheetProps> = ({
  productivity,
  orthopedicSummary,
  studentGuardrail,
  wellnessDays,
  activities,
  athleteProfile,
  distanceUnit,
  plainLanguageMode = false,
  sectionMode = 'ALL',
  onOpenDataSources,
  onOpenProfile,
}) => {
  const [hoveredPmcIdx, setHoveredPmcIdx] = useState<number | null>(null);
  const [hoveredZoneIdx, setHoveredZoneIdx] = useState<number | null>(null);

  const isCalibrating = productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0;
  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const impactAcwr = orthopedicSummary?.impactAcwr ?? 0;
  const legFreshnessPct = computeLegFreshnessPct(impactAcwr);
  const isHighImpact =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;

  const hasWearableBiometrics =
    productivity.hrvLatestMs > 0 ||
    productivity.sleepScoreLatest > 0 ||
    productivity.sleepHoursLatest > 0 ||
    productivity.rhrLatestBpm > 0;

  // Compact 42-day PMC points from wellnessDays + Garmin Load Focus daily TSS breakdown
  const pmcSeries = useMemo(() => {
    const classifyOpts = {
      ftp: athleteProfile?.ftp,
      lthr: athleteProfile?.runLthr || athleteProfile?.lthr,
      maxHr: athleteProfile?.maxHr,
      thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm,
    };
    const bucketsByDate = new Map<
      string,
      { total: number; low: number; high: number; anaerobic: number }
    >();
    for (const a of activities) {
      const d = (a.startDateLocal || '').slice(0, 10);
      if (!d) continue;
      const load = Math.max(0, Number(a.trainingLoad || 0));
      if (load <= 0) continue;
      const focus = classifyActivityGarminLoad(a, classifyOpts).type;
      const curr = bucketsByDate.get(d) || { total: 0, low: 0, high: 0, anaerobic: 0 };
      curr.total += load;
      if (focus === 'ANAEROBIC') curr.anaerobic += load;
      else if (focus === 'HIGH_AEROBIC') curr.high += load;
      else curr.low += load;
      bucketsByDate.set(d, curr);
    }
    const slice = wellnessDays.slice(-42);
    return slice.map((w) => {
      const b = bucketsByDate.get(w.date) || { total: 0, low: 0, high: 0, anaerobic: 0 };
      let dominantFocus: GarminLoadFocus | null = null;
      if (b.total > 0) {
        if (b.anaerobic >= b.high && b.anaerobic >= b.low && b.anaerobic > 0) {
          dominantFocus = 'ANAEROBIC';
        } else if (b.high >= b.low && b.high > 0) {
          dominantFocus = 'HIGH_AEROBIC';
        } else {
          dominantFocus = 'LOW_AEROBIC';
        }
      }
      return {
        date: w.date,
        ctl: Number((w.ctl || 0).toFixed(1)),
        atl: Number((w.atl || 0).toFixed(1)),
        tsb: Number((w.tsb || 0).toFixed(1)),
        tss: Math.round(b.total),
        lowTss: Math.round(b.low),
        highTss: Math.round(b.high),
        anaerobicTss: Math.round(b.anaerobic),
        dominantFocus,
      };
    });
  }, [
    wellnessDays,
    activities,
    athleteProfile?.ftp,
    athleteProfile?.runLthr,
    athleteProfile?.lthr,
    athleteProfile?.maxHr,
    athleteProfile?.thresholdPaceSecsPerKm,
  ]);

  const weeklyDistanceLabel = useMemo(() => {
    const cutoff = Date.now() - 7 * 86_400_000;
    let totalMeters = 0;
    for (const a of activities) {
      const ts = Date.parse(a.startDateLocal || '');
      if (Number.isFinite(ts) && ts < cutoff) continue;
      if (a.sportCategory === 'Running' || athleteProfile?.primarySport !== 'Running') {
        totalMeters += a.distanceMeters || 0;
      }
    }
    if (totalMeters <= 0) return '0 ' + distanceUnit;
    const val = distanceUnit === 'mi' ? totalMeters / 1609.344 : totalMeters / 1000;
    return `${val.toFixed(1)} ${distanceUnit}`;
  }, [activities, distanceUnit, athleteProfile?.primarySport]);

  const showCyclingFtpAnchor =
    athleteProfile?.primarySport === 'Cycling' ||
    (athleteProfile?.primarySport === 'Triathlon' &&
      activities.some((a) => a.sportCategory === 'Cycling'));

  // 7-day Z1-Z6 duration distribution directly from synced activity zoneSecs
  const sevenDayZones = useMemo(() => {
    const recent = activities.slice(0, 14);
    const cutoff = Date.now() - 7 * 86_400_000;
    const totals = [0, 0, 0, 0, 0, 0];
    let hasZoneSecs = false;
    for (const a of recent) {
      const ts = Date.parse(a.startDateLocal || '');
      if (Number.isFinite(ts) && ts < cutoff) continue;
      const arr = a.zoneSecs?.hr || a.zoneSecs?.pace || a.zoneSecs?.power;
      if (Array.isArray(arr) && arr.some((s) => s > 0)) {
        hasZoneSecs = true;
        for (let i = 0; i < 6; i++) totals[i] += arr[i] || 0;
      }
    }
    if (!hasZoneSecs) {
      // Fallback from 3-system productivity buckets mapped cleanly to Z2/Z4/Z5
      const bLow = productivity.buckets.find((b) => b.key === 'LOW_AEROBIC')?.sharePct || 60;
      const bHigh = productivity.buckets.find((b) => b.key === 'HIGH_AEROBIC')?.sharePct || 30;
      const bNeuro = productivity.buckets.find((b) => b.key === 'NEUROMUSCULAR')?.sharePct || 10;
      totals[0] = Math.round(bLow * 0.25) * 60;
      totals[1] = Math.round(bLow * 0.75) * 60;
      totals[2] = Math.round(bHigh * 0.42) * 60;
      totals[3] = Math.round(bHigh * 0.58) * 60;
      totals[4] = Math.round(bNeuro * 0.8) * 60;
      totals[5] = Math.round(bNeuro * 0.2) * 60;
    }
    const sum = Math.max(1, totals.reduce((a, b) => a + b, 0));
    const names = ['Recovery', 'Aerobic', 'Tempo', 'Threshold', 'VO2max', 'Sprint'];
    return totals.map((secs, i) => ({
      code: `Z${i + 1}`,
      name: names[i],
      mins: Math.round(secs / 60),
      pct: Math.round((secs / sum) * 100),
      color: STANDARD_ZONE_COLORS[i],
    }));
  }, [activities, productivity.buckets]);

  const easyPct = sevenDayZones[0].pct + sevenDayZones[1].pct;
  const modPct = sevenDayZones[2].pct + sevenDayZones[3].pct;
  const hardPct = sevenDayZones[4].pct + sevenDayZones[5].pct;

  // Recent aerobic efficiency & cardiac drift from latest steady sessions
  const durabilityStats = useMemo(() => {
    const withEf = activities.filter((a) => (a.efficiencyFactor || 0) > 0).slice(0, 8);
    const avgEf =
      withEf.length > 0
        ? withEf.reduce((acc, a) => acc + (a.efficiencyFactor || 0), 0) / withEf.length
        : null;
    const withDrift = activities
      .filter((a) => typeof a.aerobicDecouplingPct === 'number' && Number.isFinite(a.aerobicDecouplingPct))
      .slice(0, 6);
    const avgDrift =
      withDrift.length > 0
        ? withDrift.reduce((acc, a) => acc + (a.aerobicDecouplingPct || 0), 0) / withDrift.length
        : null;
    return { avgEf, avgDrift };
  }, [activities]);

  const raceReport = useMemo(
    () =>
      computeAthleteRacePredictions({
        activities,
        athleteProfile,
        wellnessDays,
      }),
    [activities, athleteProfile, wellnessDays]
  );

  const prevRunShorterOrExtra = useMemo(
    () =>
      raceReport.predictions.filter(
        (p) => p.previouslyRun && !['5k', '10k', 'half'].includes(p.id)
      ),
    [raceReport.predictions]
  );

  const baseline5k = raceReport.predictions.find((p) => p.id === '5k')?.predictedFormatted || '—';
  const baseline10k = raceReport.predictions.find((p) => p.id === '10k')?.predictedFormatted || '—';
  const baselineHalf = raceReport.predictions.find((p) => p.id === 'half')?.predictedFormatted || '—';

  const activePmcPoint =
    hoveredPmcIdx != null && pmcSeries[hoveredPmcIdx]
      ? pmcSeries[hoveredPmcIdx]
      : pmcSeries[pmcSeries.length - 1] || null;

  const strainChannels = [
    {
      label: 'Cardio',
      val: orthopedicSummary?.centralAcwr ?? productivity.acwr,
    },
    {
      label: 'Leg Impact',
      val: orthopedicSummary?.impactAcwr ?? 0,
    },
    {
      label: 'Bike Torque',
      val: orthopedicSummary?.torqueAcwr ?? 0,
    },
  ].filter((c) => c.val > 0);

  const latestWellnessDay = wellnessDays[wellnessDays.length - 1] || null;
  const hrvCorridorLow =
    latestWellnessDay?.hrvNormalBandLow && latestWellnessDay.hrvNormalBandLow > 0
      ? Math.round(latestWellnessDay.hrvNormalBandLow)
      : productivity.hrv7dAvgMs > 0
        ? Math.max(20, Math.round(productivity.hrv7dAvgMs * 0.92))
        : 0;
  const hrvCorridorHigh =
    latestWellnessDay?.hrvNormalBandHigh && latestWellnessDay.hrvNormalBandHigh > 0
      ? Math.round(latestWellnessDay.hrvNormalBandHigh)
      : productivity.hrv7dAvgMs > 0
        ? Math.round(productivity.hrv7dAvgMs * 1.09)
        : 0;

  const renderReadinessHeader = () => (
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
        Morning Readiness
      </h2>
      <span
        data-testid="morning-readiness-state-badge"
        className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
          isHighImpact
            ? 'text-[#9E2E1A] dark:text-[#FCA5A5]'
            : 'text-[#1E4D36] dark:text-[#6EE7B7]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full ${
            isHighImpact
              ? 'bg-[#B83A24] dark:bg-[#F87171]'
              : 'bg-[#1E4D36] dark:bg-[#34D399]'
          }`}
        />
        {isCalibrating
          ? 'Calibrating'
          : isHighImpact
            ? plainLanguageMode
              ? 'High impact · Go easy'
              : `High impact · ${impactAcwr.toFixed(2)}×`
            : 'Ready to train'}
      </span>
    </div>
  );

  const renderReadinessDialRow = (compact = false) => (
    <div className={`flex items-center ${compact ? 'gap-3' : 'gap-4'}`}>
      <ReadinessDualArcDial
        readinessScore={productivity.readinessScore}
        isCalibrating={isCalibrating}
        impactAcwr={impactAcwr > 0 ? impactAcwr : null}
        hrvLatestMs={productivity.hrvLatestMs}
        hrv7dAvgMs={productivity.hrv7dAvgMs}
        sleepHours={productivity.sleepHoursLatest}
        sleepScore={productivity.sleepScoreLatest}
        rhrLatestBpm={productivity.rhrLatestBpm}
        size="md"
      />
      <div className={`min-w-0 flex-1 ${compact ? 'space-y-1.5' : 'space-y-2'}`}>
        <p
          data-testid="readiness-guardrail-reconciliation"
          className={`text-[13px] font-normal text-ap-ink dark:text-ap-chalk ${
            compact ? 'leading-snug line-clamp-3' : 'leading-relaxed'
          }`}
        >
          {isHighImpact
            ? plainLanguageMode
              ? `Your energy is high (${productivity.readinessScore}%), but your legs took heavy impact this week. Keep today low-impact or easy.`
              : `Engine is primed (${productivity.readinessScore}%), but 7d leg impact is ${impactAcwr.toFixed(2)}× normal. Protect lower legs today.`
            : productivity.headlineWhy || 'Recovery and recent training load are aligned for today’s workout.'}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#1E4D36] dark:bg-[#34D399]" aria-hidden="true" />
            {plainLanguageMode ? 'Energy' : 'Engine'}{' '}
            {isCalibrating ? '—' : `${productivity.readinessScore}%`}
          </span>
          {legFreshnessPct !== null && (
            <span className="inline-flex items-center gap-1">
              <span
                className={`w-2 h-2 rounded-full ${legFreshnessPct < 45 ? 'bg-[#EF4444]' : 'bg-[#10B981]'}`}
                aria-hidden="true"
              />
              Legs {legFreshnessPct}%
              {!plainLanguageMode ? ` (${impactAcwr.toFixed(2)}×)` : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  if (sectionMode === 'READINESS_ONLY') {
    return (
      <section
        data-testid="today-readiness-panel"
        className="mr-open-surface mr-mobile-flat-card p-3.5 space-y-2.5"
      >
        <div data-tour-anchor="today-morning-readiness" className="space-y-2.5">
          {renderReadinessHeader()}
          {renderReadinessDialRow(true)}
          <div className="pt-2.5 border-t border-[var(--mr-wb-hairline)]">
            {hasWearableBiometrics ? (
              <div className="grid grid-cols-4 gap-1.5 tabular-nums">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">HRV</div>
                  <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                    {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs}ms` : '—'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Sleep</div>
                  <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                    {productivity.sleepHoursLatest > 0 ? `${productivity.sleepHoursLatest}h` : '—'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">RHR</div>
                  <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                    {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm}` : '—'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">EF</div>
                  <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                    {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
                  </div>
                </div>
              </div>
            ) : (
              <div data-testid="strava-only-readiness-summary" className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5 tabular-nums">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      {plainLanguageMode ? 'Fresh' : 'Form'}
                    </div>
                    <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                      {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Fitness</div>
                    <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                      {productivity.ctl.toFixed(0)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">7d Load</div>
                    <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                      {productivity.acuteLoad7d}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">EF</div>
                    <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                      {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
                    </div>
                  </div>
                </div>
                {(onOpenDataSources || onOpenProfile) && (
                  <button
                    type="button"
                    data-testid="circadian-link-wearable-btn"
                    onClick={onOpenDataSources || onOpenProfile}
                    className="mr-action-quiet !justify-start !px-2.5 text-left text-xs font-medium"
                  >
                    Link Garmin, Wahoo, Polar, or Intervals.icu for sleep &amp; HRV
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  const renderFitnessColumn = () => (
      <div
        data-tour-anchor="today-fitness-pmc"
        className="p-3.5 sm:p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              {plainLanguageMode ? 'Fitness & Race Outlook' : 'Fitness, Strain & Race Readiness'}
            </h2>
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {productivity.ctlRamp7d >= 0 ? `+${productivity.ctlRamp7d.toFixed(1)}` : productivity.ctlRamp7d.toFixed(1)}
              {plainLanguageMode ? ' /wk' : ' CTL/wk'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 tabular-nums">
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Fitness' : 'Fitness (CTL)'}
              </div>
              <div className="text-[22px] font-bold tracking-tight text-ap-ink dark:text-ap-chalk leading-none mt-1.5">
                {productivity.ctl.toFixed(0)}
              </div>
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
                {plainLanguageMode
                  ? '6-week base'
                  : orthopedicSummary
                    ? `Impact ${orthopedicSummary.impactAcwr.toFixed(2)}×`
                    : '42d avg'}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Recent Fatigue' : 'Fatigue (ATL)'}
              </div>
              <div className="text-[22px] font-bold tracking-tight text-ap-ink dark:text-ap-chalk leading-none mt-1.5">
                {Math.round(wellnessDays[wellnessDays.length - 1]?.atl || productivity.ctl)}
              </div>
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
                {plainLanguageMode
                  ? `${productivity.acuteLoad7d} 7d effort`
                  : `7d: ${productivity.acuteLoad7d} TSS`}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Freshness' : 'Form (TSB)'}
              </div>
              <div className="text-[22px] font-bold tracking-tight text-ap-ink dark:text-ap-chalk leading-none mt-1.5">
                {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
              </div>
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
                {productivity.tsb >= 5 ? 'Fresh' : productivity.tsb >= -10 ? 'Balanced' : 'Building'}
              </div>
            </div>
          </div>

          {/* 42-Day Interactive Scrub PMC Chart with Garmin Load Focus Bars */}
          {pmcSeries.length >= 2 && (() => {
            const maxVal = Math.max(25, ...pmcSeries.map((p) => Math.max(p.ctl, p.atl)));
            const maxTss = Math.max(50, ...pmcSeries.map((p) => p.tss));
            const w = 420;
            const h = 76;
            const baseY = h - 4;
            const maxBarH = h - 18;
            const xAt = (i: number) => 4 + (i / Math.max(1, pmcSeries.length - 1)) * (w - 8);
            const yAt = (v: number) => h - 6 - (v / maxVal) * (h - 14);
            const ctlPath = pmcSeries
              .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)},${yAt(p.ctl).toFixed(1)}`)
              .join(' ');
            const atlPath = pmcSeries
              .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)},${yAt(p.atl).toFixed(1)}`)
              .join(' ');
            const activeIdx = hoveredPmcIdx ?? pmcSeries.length - 1;
            const activeX = xAt(activeIdx);

            return (
              <div className="pt-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {activePmcPoint ? (
                    <span className="text-ap-ink dark:text-ap-chalk font-medium">
                      {activePmcPoint.date} · {plainLanguageMode ? 'Fit' : 'CTL'} {activePmcPoint.ctl} ·{' '}
                      {plainLanguageMode ? 'Fatigue' : 'ATL'} {activePmcPoint.atl} ·{' '}
                      {plainLanguageMode ? 'Fresh' : 'Form'}{' '}
                      {activePmcPoint.tsb > 0 ? `+${activePmcPoint.tsb}` : activePmcPoint.tsb}
                      {activePmcPoint.tss > 0 ? (
                        <>
                          {' · '}
                          {activePmcPoint.tss} {plainLanguageMode ? 'effort' : 'TSS'}
                          {activePmcPoint.dominantFocus && (
                            <span
                              className="ml-1 font-semibold"
                              style={{ color: GARMIN_LOAD_FOCUS_META[activePmcPoint.dominantFocus].solidColor }}
                            >
                              ({GARMIN_LOAD_FOCUS_META[activePmcPoint.dominantFocus].label})
                            </span>
                          )}
                        </>
                      ) : null}
                    </span>
                  ) : (
                    <span>6-Week Fitness Trend</span>
                  )}
                  <span>42d</span>
                </div>
                <svg
                  data-testid="today-pmc-scrub-chart"
                  viewBox={`0 0 ${w} ${h}`}
                  className="w-full h-[76px] block cursor-crosshair select-none"
                  onMouseLeave={() => setHoveredPmcIdx(null)}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    setHoveredPmcIdx(Math.round(frac * (pmcSeries.length - 1)));
                  }}
                >
                  {pmcSeries.map((p, i) => {
                    if (p.tss <= 0) return null;
                    const cx = xAt(i) - 2.5;
                    const barW = 5;
                    const totalH = Math.max(3, (p.tss / maxTss) * maxBarH);
                    const denom = Math.max(1, p.lowTss + p.highTss + p.anaerobicTss);
                    const lowH = p.lowTss > 0 ? (p.lowTss / denom) * totalH : 0;
                    const highH = p.highTss > 0 ? (p.highTss / denom) * totalH : 0;
                    const anaH = p.anaerobicTss > 0 ? (p.anaerobicTss / denom) * totalH : 0;
                    const opacity = hoveredPmcIdx === i ? 0.95 : 0.62;
                    return (
                      <g key={p.date} data-load-focus={p.dominantFocus || 'LOW_AEROBIC'}>
                        {lowH > 0 && (
                          <rect
                            x={cx}
                            y={baseY - lowH}
                            width={barW}
                            height={lowH}
                            rx="1.5"
                            fill={GARMIN_LOAD_FOCUS_META.LOW_AEROBIC.solidColor}
                            fillOpacity={opacity}
                          />
                        )}
                        {highH > 0 && (
                          <rect
                            x={cx}
                            y={baseY - lowH - highH}
                            width={barW}
                            height={highH}
                            rx="1.5"
                            fill={GARMIN_LOAD_FOCUS_META.HIGH_AEROBIC.solidColor}
                            fillOpacity={opacity}
                          />
                        )}
                        {anaH > 0 && (
                          <rect
                            x={cx}
                            y={baseY - lowH - highH - anaH}
                            width={barW}
                            height={anaH}
                            rx="1.5"
                            fill={GARMIN_LOAD_FOCUS_META.ANAEROBIC.solidColor}
                            fillOpacity={opacity}
                          />
                        )}
                      </g>
                    );
                  })}
                  <path d={ctlPath} fill="none" stroke="#1E4D36" strokeWidth="2.2" strokeLinecap="round" />
                  <path d={atlPath} fill="none" stroke="#EF4444" strokeWidth="1.5" strokeOpacity="0.8" strokeLinecap="round" />
                  {hoveredPmcIdx !== null && (
                    <>
                      <line
                        x1={activeX}
                        y1="2"
                        x2={activeX}
                        y2={baseY}
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        className="text-ap-ink/40 dark:text-ap-chalk/40"
                      />
                      <circle
                        cx={activeX}
                        cy={yAt(pmcSeries[activeIdx].ctl)}
                        r="3.5"
                        fill="#1E4D36"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                      />
                    </>
                  )}
                </svg>
                <div
                  data-testid="today-pmc-load-focus-legend"
                  className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-ap-muted dark:text-ap-muted-dark"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: GARMIN_LOAD_FOCUS_META.LOW_AEROBIC.solidColor }}
                    />
                    Low Aerobic
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: GARMIN_LOAD_FOCUS_META.HIGH_AEROBIC.solidColor }}
                    />
                    High Aerobic
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: GARMIN_LOAD_FOCUS_META.ANAEROBIC.solidColor }}
                    />
                    Anaerobic
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Pro-Mode 3-Channel Strain Gauges (Hidden in Simple Mode for visual calm) */}
          {!plainLanguageMode && strainChannels.length > 0 && (
            <div
              data-testid="today-pro-strain-channels"
              className="grid grid-cols-3 gap-3 pt-2.5 border-t border-black/[0.05] dark:border-white/[0.06] tabular-nums"
            >
              {strainChannels.map((ch) => {
                const pct = Math.max(6, Math.min(100, (ch.val / 2.2) * 100));
                const color = ch.val >= 1.5 ? '#EF4444' : ch.val >= 1.3 ? '#F59E0B' : '#10B981';
                return (
                  <div key={ch.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ap-muted dark:text-ap-muted-dark">{ch.label}</span>
                      <span className="font-bold" style={{ color }}>
                        {ch.val.toFixed(2)}×
                      </span>
                    </div>
                    <div className="relative h-1.5 rounded-full bg-black/[0.07] dark:bg-white/10">
                      <div
                        className="absolute -top-0.5 bottom-[-2px] border-x border-[#121413]/35 dark:border-white/35 pointer-events-none"
                        style={{ left: '36%', width: '19%' }}
                        title="Safe corridor: 0.8–1.2×"
                      />
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Open Race Projections Strip (Baseline + Dynamically Detected Previously Run Distances) */}
        <div
          data-testid="today-race-predictors"
          className="pt-3 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2.5 tabular-nums"
        >
          <div className="grid grid-cols-4 gap-2">
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">5K Est.</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-1">{baseline5k}</div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">10K Est.</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-1">{baseline10k}</div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Half</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-1">{baselineHalf}</div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Score' : 'VDOT'}
              </div>
              <div className="text-lg font-bold tracking-tight text-[#1E4D36] dark:text-[#34D399] mt-1">
                {raceReport.vdot.toFixed(1)}
              </div>
            </div>
          </div>

          {prevRunShorterOrExtra.length > 0 && (
            <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.05]">
              <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark mb-1.5">
                Previously Run Race Distances
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {prevRunShorterOrExtra.map((pred) => (
                  <div key={pred.id}>
                    <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                      {pred.label} Est.
                    </div>
                    <div className="text-sm font-bold tracking-tight text-ap-ink dark:text-ap-chalk">
                      {pred.predictedFormatted}
                    </div>
                    {pred.previousBestFormatted && (
                      <div className="text-[10px] text-ap-muted dark:text-ap-muted-dark">
                        Best {pred.previousBestFormatted}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
  );

  const renderZoneMixColumn = () => (
      <div
        data-tour-anchor="today-zone-mix"
        className="p-3.5 sm:p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              {plainLanguageMode ? 'This Week’s Intensity' : '7-Day Zone Mix'}
            </h2>
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {plainLanguageMode
                ? `${easyPct}% easy`
                : `${easyPct} / ${modPct} / ${hardPct}`}
            </span>
          </div>

          <div className="space-y-2 text-xs tabular-nums">
            {sevenDayZones.map((z, idx) => (
              <div
                key={z.code}
                onMouseEnter={() => setHoveredZoneIdx(idx)}
                onMouseLeave={() => setHoveredZoneIdx((prev) => (prev === idx ? null : prev))}
                className={`grid ${
                  plainLanguageMode
                    ? 'grid-cols-[96px_1fr_44px]'
                    : 'grid-cols-[26px_74px_1fr_44px]'
                } items-center gap-2 py-0.5 rounded-md transition-colors ${
                  hoveredZoneIdx === idx ? 'bg-black/[0.03] dark:bg-white/[0.04] px-1.5 -mx-1.5' : ''
                }`}
              >
                {!plainLanguageMode && (
                  <span className="font-bold text-xs" style={{ color: z.color }}>
                    {z.code}
                  </span>
                )}
                <span className="text-ap-muted dark:text-ap-muted-dark truncate flex items-center gap-1.5">
                  {plainLanguageMode && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: z.color }} />
                  )}
                  <span className="truncate">{z.name}</span>
                </span>
                <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-200"
                    style={{
                      width: `${Math.max(z.pct > 0 ? 4 : 0, z.pct)}%`,
                      backgroundColor: z.color,
                    }}
                  />
                </div>
                <span className="text-right font-semibold text-ap-ink dark:text-ap-chalk text-xs">
                  {hoveredZoneIdx === idx ? `${z.pct}%` : `${z.mins}m`}
                </span>
              </div>
            ))}
          </div>

          <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
            {easyPct < 65
              ? `${easyPct}% easy running vs 70–80% target. Add relaxed aerobic miles to widen your base.`
              : `${easyPct}% easy aerobic base with ${modPct + hardPct}% quality work this week.`}
          </p>
        </div>

        {/* Pro-Mode Calibration Anchors (Hidden in Simple Mode; Sport-Aware — No Cycling FTP for Runners) */}
        {!plainLanguageMode ? (
          <div
            data-testid="today-pro-calibration-anchors"
            className="grid grid-cols-2 gap-x-4 gap-y-3 pt-3 border-t border-black/[0.05] dark:border-white/[0.06] tabular-nums"
          >
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">LT2 Pace</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                {athleteProfile?.thresholdPaceSecsPerKm
                  ? formatPace(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">LTHR</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                {athleteProfile?.runLthr || athleteProfile?.lthr || 175}{' '}
                <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">bpm</span>
              </div>
            </div>
            {showCyclingFtpAnchor ? (
              <div>
                <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Cycling FTP</div>
                <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                  {athleteProfile?.ftp || '—'}{' '}
                  {athleteProfile?.ftp ? (
                    <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">W</span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div>
                <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">7d Volume</div>
                <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                  {weeklyDistanceLabel}
                </div>
              </div>
            )}
            <div>
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">VO2max</div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                {athleteProfile?.vo2MaxRunning || athleteProfile?.vo2MaxCycling || '—'}
              </div>
            </div>
          </div>
        ) : (
          <div
            data-testid="today-simple-threshold-summary"
            className="pt-3 border-t border-black/[0.05] dark:border-white/[0.06] flex items-baseline justify-between tabular-nums"
          >
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Threshold pace</span>
            <strong className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk">
              {athleteProfile?.thresholdPaceSecsPerKm
                ? formatPace(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)
                : '—'}
            </strong>
          </div>
        )}
      </div>
  );

  if (sectionMode === 'SECONDARY_ONLY') {
    return (
      <section className="mr-open-surface mr-mobile-flat-card overflow-hidden grid grid-cols-1 divide-y divide-[var(--mr-wb-hairline)]">
        {renderFitnessColumn()}
        {renderZoneMixColumn()}
      </section>
    );
  }

  return (
    <section
      data-testid="today-readiness-panel"
      className="mr-open-surface mr-mobile-flat-card overflow-hidden grid grid-cols-1 xl:grid-cols-[1.05fr_1.25fr_1.05fr] divide-y xl:divide-y-0 xl:divide-x divide-[var(--mr-wb-hairline)] items-stretch"
    >
      {/* COL 1: Morning Readiness (Same-Polarity Rings) + Biometrics + Aerobic Durability */}
      <div
        data-tour-anchor="today-morning-readiness"
        className="p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          {renderReadinessHeader()}
          {renderReadinessDialRow(false)}
        </div>

        {/* Open Airy Biometrics + Durability Metrics (Unified Typographic Scale) */}
        <div className="space-y-4 pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
          {hasWearableBiometrics ? (
            <div className="grid grid-cols-3 gap-3 tabular-nums">
              <div>
                <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">HRV</div>
                <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                  {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
                </div>
                {hrvCorridorLow > 0 && hrvCorridorHigh > 0 && (
                  <div
                    data-testid="today-hrv-normal-corridor"
                    className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1"
                  >
                    Normal {hrvCorridorLow}–{hrvCorridorHigh}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Sleep</div>
                <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                  {productivity.sleepHoursLatest > 0 ? `${productivity.sleepHoursLatest}h` : '—'}
                </div>
                {productivity.sleepScoreLatest > 0 && (
                  <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
                    Score {productivity.sleepScoreLatest}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Resting HR</div>
                <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                  {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm}` : '—'}
                  {productivity.rhrLatestBpm > 0 && (
                    <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark ml-1">bpm</span>
                  )}
                </div>
                <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
                  {productivity.rhrDeltaBpm === 0
                    ? 'At baseline'
                    : `${productivity.rhrDeltaBpm > 0 ? '+' : ''}${productivity.rhrDeltaBpm} vs base`}
                </div>
              </div>
            </div>
          ) : (
            <div data-testid="strava-only-readiness-summary" className="space-y-2">
              <div className="grid grid-cols-3 gap-3 tabular-nums">
                <div>
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    {plainLanguageMode ? 'Freshness' : 'Form'}
                  </div>
                  <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                    {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Fitness</div>
                  <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                    {productivity.ctl.toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                    {plainLanguageMode ? '7d Effort' : '7d Load'}
                  </div>
                  <div className="text-[22px] font-bold tracking-tight leading-none text-ap-ink dark:text-ap-chalk mt-1.5">
                    {productivity.acuteLoad7d}
                  </div>
                </div>
              </div>
              {(onOpenDataSources || onOpenProfile) && (
                <button
                  type="button"
                  data-testid="circadian-link-wearable-btn"
                  onClick={onOpenDataSources || onOpenProfile}
                  className="mr-action-quiet !justify-start !px-2.5 text-left text-xs font-medium"
                >
                  Link Garmin, Wahoo, Polar, or Intervals.icu for overnight sleep &amp; HRV
                </button>
              )}
            </div>
          )}

          {/* Aerobic Durability & Efficiency Row */}
          <div className="grid grid-cols-2 gap-3 tabular-nums pt-3 border-t border-black/[0.04] dark:border-white/[0.05]">
            <div className="flex flex-col justify-between">
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Aerobic Efficiency' : 'Aerobic Efficiency (EF)'}
              </div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
                {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
                {typeof productivity.efDeltaPct === 'number' && (
                  <span
                    className={`ml-1.5 text-xs font-semibold ${
                      productivity.efDeltaPct >= 0
                        ? 'text-[#1E4D36] dark:text-[#34D399]'
                        : 'text-[#B83A24]'
                    }`}
                  >
                    {productivity.efDeltaPct >= 0 ? '+' : ''}
                    {productivity.efDeltaPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col justify-between">
              <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Heart Rate Drift' : 'Cardiac Drift (Pa:Hr)'}
              </div>
              <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
                {durabilityStats.avgDrift != null ? `${durabilityStats.avgDrift.toFixed(1)}%` : '< 5%'}
                <span className="ml-1.5 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  {durabilityStats.avgDrift != null && durabilityStats.avgDrift > 5 ? 'Drifting' : 'Steady'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* COL 2: Fitness, Interactive 42d PMC Scrub, 3-Channel Strain (Pro) & Race Predictions */}
      {renderFitnessColumn()}

      {/* COL 3: Standardized Z1-Z6 Zone Mix + Calibration Anchors (Pro) */}
      {renderZoneMixColumn()}
    </section>
  );
};
