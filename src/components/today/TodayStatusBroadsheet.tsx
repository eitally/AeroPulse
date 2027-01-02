import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from '../icons/PhosphorIcons';
import { computeLegFreshnessPct } from './ReadinessDualArcDial';
import { DomusReadinessDial } from './DomusReadinessDial';
import {
  LinearAcwrStrainCorridor,
  SpeedReservePaceRuler,
  StackedPmcLoadFormChart,
  TrackMaterialZoneRibbon,
  TwinReadinessBalanceBeam,
  type PmcPointItem,
} from './AtelierPhysiologyCharts';
import {
  classifyActivityGarminLoad,
  type GarminLoadFocus,
} from '../../physiology/garminLoadFocus';
import {
  computeLargestRemainderZoneMix,
  formatCanonicalPmcSnapshot,
} from '../../utils/atelierMetricsHelpers';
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
  nextRaceKicker?: string | null;
  butlerLine?: string | null;
  onOpenDataSources?: () => void;
  onOpenProfile?: () => void;
}

/**
 * Trackside Atelier v5.0 Dual-Engine Physiology Broadsheet (Concept 04).
 * Zero concentric donut distortion, exact 1-decimal CTL - ATL = TSB arithmetic,
 * largest-remainder 100% zone ribbon, stacked 42d load/form strips, and linear ACWR corridor.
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
  nextRaceKicker = null,
  butlerLine = null,
  onOpenDataSources,
  onOpenProfile,
}) => {
  const [hoveredPmcIdx, setHoveredPmcIdx] = useState<number | null>(null);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState<boolean>(false);

  const isCalibrating = productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0;
  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const impactAcwr = orthopedicSummary?.impactAcwr ?? 0;
  const legFreshnessPct = computeLegFreshnessPct(impactAcwr);
  const isHighImpact =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;
  const horizonTone: 'prime' | 'caution' | 'strained' =
    isHighImpact || (legFreshnessPct !== null && legFreshnessPct < 45)
      ? 'strained'
      : isCalibrating ||
          productivity.readinessScore < 72 ||
          (legFreshnessPct !== null && legFreshnessPct < 70)
        ? 'caution'
        : 'prime';

  const hasWearableBiometrics =
    productivity.hrvLatestMs > 0 ||
    productivity.sleepScoreLatest > 0 ||
    productivity.sleepHoursLatest > 0 ||
    productivity.rhrLatestBpm > 0;

  const latestWellnessDay = wellnessDays[wellnessDays.length - 1] || null;
  const canonicalPmc = useMemo(
    () =>
      formatCanonicalPmcSnapshot(
        latestWellnessDay?.ctl ?? productivity.ctl,
        latestWellnessDay?.atl ?? productivity.ctl
      ),
    [latestWellnessDay?.ctl, latestWellnessDay?.atl, productivity.ctl]
  );

  const pmcSeries = useMemo<PmcPointItem[]>(() => {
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
    return wellnessDays.slice(-42).map((w) => {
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
      const snap = formatCanonicalPmcSnapshot(w.ctl || 0, w.atl || 0);
      return {
        date: w.date,
        ctl: snap.ctl,
        atl: snap.atl,
        tsb: snap.tsb,
        tss: Math.round(b.total),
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

  const weeklyMeters = useMemo(() => {
    const cutoff = Date.now() - 7 * 86_400_000;
    let totalMeters = 0;
    for (const a of activities) {
      const ts = Date.parse(a.startDateLocal || '');
      if (Number.isFinite(ts) && ts < cutoff) continue;
      if (a.sportCategory === 'Running' || athleteProfile?.primarySport !== 'Running') {
        totalMeters += a.distanceMeters || 0;
      }
    }
    return totalMeters;
  }, [activities, athleteProfile?.primarySport]);

  const weeklyMiles = weeklyMeters > 0 ? weeklyMeters / 1609.344 : 0;
  const weeklyDistanceLabel = useMemo(() => {
    if (weeklyMeters <= 0) return `0 ${distanceUnit}`;
    const val = distanceUnit === 'mi' ? weeklyMiles : weeklyMeters / 1000;
    return `${val.toFixed(1)} ${distanceUnit}`;
  }, [weeklyMeters, weeklyMiles, distanceUnit]);

  const showCyclingFtpAnchor =
    athleteProfile?.primarySport === 'Cycling' ||
    (athleteProfile?.primarySport === 'Triathlon' &&
      activities.some((a) => a.sportCategory === 'Cycling'));

  const zoneMixData = useMemo(() => {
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
    const mix = computeLargestRemainderZoneMix(totals);
    const names = ['Recovery', 'Aerobic', 'Tempo', 'Threshold', 'VO2max', 'Sprint'];
    return {
      ...mix,
      zones: totals.map((secs, i) => ({
        code: `Z${i + 1}`,
        name: names[i],
        mins: Math.round(secs / 60),
        pct: mix.zonePcts[i],
      })),
    };
  }, [activities, productivity.buckets]);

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

  const baseline5k = raceReport.predictions.find((p) => p.id === '5k')?.predictedFormatted || '—';
  const baseline10k = raceReport.predictions.find((p) => p.id === '10k')?.predictedFormatted || '—';
  const baselineHalf = raceReport.predictions.find((p) => p.id === 'half')?.predictedFormatted || '—';
  const lt2Formatted = athleteProfile?.thresholdPaceSecsPerKm
    ? formatPace(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)
    : '—';

  const strainChannels = [
    { label: 'Bike torque', val: orthopedicSummary?.torqueAcwr ?? 0 },
    { label: 'Cardio load', val: orthopedicSummary?.centralAcwr ?? productivity.acwr },
    { label: 'Leg impact', val: orthopedicSummary?.impactAcwr ?? 0 },
  ].filter((c) => c.val > 0);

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

  const sleepFormatted = useMemo(() => {
    const hrs = productivity.sleepHoursLatest || 0;
    if (hrs <= 0) return '—';
    const whole = Math.floor(hrs);
    const mins = Math.round((hrs - whole) * 60);
    return `${whole}h ${String(mins).padStart(2, '0')}m`;
  }, [productivity.sleepHoursLatest]);

  const renderReadinessHeader = () => (
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-sans font-semibold tracking-normal text-[15px] text-[#121413] dark:text-[#F6F3EC]">
        Morning Readiness
      </h2>
      <span
        data-testid="morning-readiness-state-badge"
        className={`inline-flex items-center gap-1.5 text-[13px] font-semibold tabular-nums ${
          isHighImpact
            ? 'text-[#8F2414] dark:text-[#F07A65]'
            : 'text-[#1E4D36] dark:text-[#86EFAC]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full ${
            isHighImpact
              ? 'bg-[#B83A24] dark:bg-[#F07A65]'
              : 'bg-[#1E4D36] dark:bg-[#86EFAC]'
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

  const renderVerdictCopy = (compact = false) => (
    <p
      data-testid="readiness-guardrail-reconciliation"
      className={`text-[15px] text-[#524E46] dark:text-[#D4CFC4] max-w-[56ch] ${
        compact ? 'text-[13px] leading-snug' : 'leading-relaxed'
      }`}
    >
      {isHighImpact
        ? plainLanguageMode ? (
            <>
              Your aerobic engine is primed ({productivity.readinessScore}%), but recent running
              impact jumped sharply.{' '}
              <strong className="text-[#B83A24] dark:text-[#F07A65]">
                Keep today low-impact or easy.
              </strong>
            </>
          ) : (
            <>
              Your aerobic engine is primed ({productivity.readinessScore}%), but 7-day bone and
              tendon impact jumped above baseline.{' '}
              <strong className="text-[#B83A24] dark:text-[#F07A65]">
                Protect lower legs today.
              </strong>
            </>
          )
        : productivity.headlineWhy ||
          'Recovery and recent training load are aligned for today’s planned session.'}
    </p>
  );

  if (sectionMode === 'READINESS_ONLY') {
    const todayKicker = new Date()
      .toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
      .toUpperCase();
    const compactRaceTag = nextRaceKicker
      ? nextRaceKicker
          .toUpperCase()
          .replace(/\bIN\s+(\d+D)\b/, '$1')
          .replace(/^(\S+\s+\S+).*\s+(\d+D)$/, '$1 $2')
      : null;
    const defaultButlerLine = isCalibrating
      ? 'Still learning your baseline — keep today light and easy while we gather a few more mornings.'
      : isHighImpact
        ? `Your energy is strong (${Math.round(productivity.readinessScore)}%), but leg impact ran high this week — favor an easy spin or gentle jog today.`
        : productivity.headlineWhy ||
          "You're rested and ready — recovery and recent training are aligned for today.";

    return (
      <section
        data-testid="today-readiness-panel"
        className="border-b border-[#DDD8CC] dark:border-[#2A2F2D] px-4 pt-3.5 pb-0 bg-transparent text-[#121413] dark:text-[#F6F3EC]"
      >
        <div className="mr-horizon-light-pipe" data-tone={horizonTone} aria-hidden="true" />
        <div data-tour-anchor="today-morning-readiness" className="flex flex-col items-center">
          {/* Calm Plaster Masthead */}
          <div className="w-full flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
            <span className="truncate">
              {todayKicker}
              {compactRaceTag ? ` · ${compactRaceTag}` : ''}
            </span>
            <span
              data-testid="morning-readiness-state-badge"
              className={`inline-flex items-center gap-1.5 font-semibold shrink-0 whitespace-nowrap ${
                isCalibrating
                  ? 'text-[#57544D] dark:text-[#A39E93]'
                  : isHighImpact
                    ? 'text-[#9E2E1A] dark:text-[#F07A65]'
                    : 'text-[#1E4D36] dark:text-[#86EFAC]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  isCalibrating
                    ? 'bg-[#8E887B]'
                    : isHighImpact
                      ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                      : 'bg-[#1E4D36] dark:bg-[#86EFAC]'
                }`}
              />
              {isCalibrating ? 'CALIBRATING' : isHighImpact ? 'HIGH IMPACT' : 'READY'}
            </span>
          </div>

          {/* Calm Semantic Heading (Preserves Domus Balance & Accessibility) */}
          <h1 className="font-sans font-semibold text-[18px] leading-tight tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC] text-center mt-2">
            {isCalibrating
              ? 'Calibrating your baseline.'
              : isHighImpact
                ? 'Smart recovery builds speed.'
                : 'Ready to roll today.'}
          </h1>

          {/* Domus Sculptural Recessed-Stone Horological Dial Centerpiece */}
          <div className="pt-2.5 pb-2.5 flex justify-center">
            <DomusReadinessDial
              readinessScore={productivity.readinessScore}
              legFreshnessPct={legFreshnessPct}
              impactAcwr={impactAcwr > 0 ? impactAcwr : null}
              isCalibrating={isCalibrating}
              isHighImpact={isHighImpact}
              hrvLatestMs={productivity.hrvLatestMs}
              hrv7dAvgMs={productivity.hrv7dAvgMs}
              sleepHours={productivity.sleepHoursLatest}
              sleepScore={productivity.sleepScoreLatest}
              rhrLatestBpm={productivity.rhrLatestBpm}
              sizePx={220}
            />
          </div>

          {/* Quiet Butler 1-Sentence Morning Guidance */}
          <p
            data-testid="readiness-guardrail-reconciliation"
            className="text-[14px] leading-[1.45] text-[#524E46] dark:text-[#C8C2B6] max-w-[36ch] text-center pb-4"
          >
            {butlerLine || defaultButlerLine}
          </p>

          {/* Plain-English Biometric Hairline Ticker (All >= 11px, Zero Acronyms) */}
          <div className="w-full border-t border-[#DDD8CC] dark:border-[#2A2F2D] py-3">
            {hasWearableBiometrics ? (
              <div className="grid grid-cols-3 divide-x divide-[#DDD8CC] dark:divide-[#2A2F2D] text-center tabular-nums">
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">
                    Sleep
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] mt-0.5 whitespace-nowrap">
                    {productivity.sleepHoursLatest > 0
                      ? `${productivity.sleepHoursLatest.toFixed(1)}h`
                      : '—'}
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">
                    Resting HR
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] mt-0.5 whitespace-nowrap">
                    {productivity.rhrLatestBpm > 0
                      ? `${productivity.rhrLatestBpm} bpm`
                      : '—'}
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">
                    Recovery
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] mt-0.5 whitespace-nowrap">
                    {productivity.hrvLatestMs > 0
                      ? `${productivity.hrvLatestMs} ms`
                      : canonicalPmc.tsbText}
                  </div>
                </div>
              </div>
            ) : (
              <div
                data-testid="strava-only-readiness-summary"
                className="flex items-center justify-between gap-2 text-[12px] tabular-nums"
              >
                <div className="flex items-center gap-3.5 flex-wrap">
                  <span>
                    <span className="text-[#57544D] dark:text-[#A39E93]">Freshness </span>
                    <strong className="text-[#121413] dark:text-[#F6F3EC]">
                      {canonicalPmc.tsbText}
                    </strong>
                  </span>
                  <span>
                    <span className="text-[#57544D] dark:text-[#A39E93]">Fitness </span>
                    <strong className="text-[#121413] dark:text-[#F6F3EC]">
                      {canonicalPmc.ctlText}
                    </strong>
                  </span>
                </div>
                {(onOpenDataSources || onOpenProfile) && (
                  <button
                    type="button"
                    data-testid="circadian-link-wearable-btn"
                    onClick={onOpenDataSources || onOpenProfile}
                    className="min-h-[44px] rounded-full px-3.5 bg-[#B83A24]/10 text-[11.5px] font-semibold text-[#9E2E1A] dark:text-[#F07A65] cursor-pointer whitespace-nowrap inline-flex items-center"
                  >
                    + Sleep &amp; HR
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  const renderAnalyticsBand = (mobileCompact = false) => (
    <div className="grid grid-cols-1 xl:grid-cols-[1.32fr_1fr] border-b border-[#CFC9BC] dark:border-[#2C312E]">
      <div
        data-tour-anchor="today-fitness-pmc"
        className="py-6 xl:pr-8 xl:border-r border-b xl:border-b-0 border-[#CFC9BC] dark:border-[#2C312E] space-y-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
            {mobileCompact
              ? '6-week trend'
              : plainLanguageMode
                ? '42-day fitness & freshness'
                : '42-day load & form'}
          </h3>
          <span className="text-[12.5px] sm:text-[13px] text-[#524E46] dark:text-[#A39E93]">
            {mobileCompact ? 'Fitness, fatigue & freshness' : 'Shared timeline · exact daily precision'}
          </span>
        </div>
        <StackedPmcLoadFormChart
          series={pmcSeries}
          hoveredIdx={hoveredPmcIdx}
          onHoverIdx={setHoveredPmcIdx}
          plainLanguageMode={plainLanguageMode}
          mobileCompact={mobileCompact}
        />
      </div>

      <div data-tour-anchor="today-zone-mix" className="py-6 xl:pl-8 flex flex-col gap-7">
        {!plainLanguageMode && strainChannels.length > 0 && (
          <LinearAcwrStrainCorridor channels={strainChannels} mobileCompact={mobileCompact} />
        )}

        <TrackMaterialZoneRibbon
          zones={zoneMixData.zones}
          easyPct={zoneMixData.easyPct}
          modPct={zoneMixData.modPct}
          hardPct={zoneMixData.hardPct}
          totalMins={zoneMixData.totalMins}
          plainLanguageMode={plainLanguageMode || mobileCompact}
        />

        {!plainLanguageMode && !mobileCompact ? (
          <div
            data-testid="today-pro-calibration-anchors"
            className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-x-6 gap-y-3 pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E] tabular-nums"
          >
            <div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">LT2 pace</div>
              <div className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {lt2Formatted}
              </div>
            </div>
            <div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">LTHR</div>
              <div className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {athleteProfile?.runLthr || athleteProfile?.lthr || 175} bpm
              </div>
            </div>
            {showCyclingFtpAnchor ? (
              <div>
                <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Cycling FTP</div>
                <div className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                  {athleteProfile?.ftp ? `${athleteProfile.ftp} W` : '—'}
                </div>
              </div>
            ) : (
              <div>
                <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">7d volume</div>
                <div className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                  {weeklyDistanceLabel}
                </div>
              </div>
            )}
            <div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Aerobic EF</div>
              <div className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
              </div>
            </div>
          </div>
        ) : mobileCompact ? (
          <div
            data-testid="today-simple-threshold-summary"
            className="grid grid-cols-2 gap-4 pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E] tabular-nums"
          >
            <div>
              <div className="text-[11.5px] text-[#524E46] dark:text-[#A39E93]">Threshold pace</div>
              <strong className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight block">
                {lt2Formatted}
              </strong>
            </div>
            <div>
              <div className="text-[11.5px] text-[#524E46] dark:text-[#A39E93]">Weekly distance</div>
              <strong className="font-display text-[24px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight block">
                {weeklyDistanceLabel}
              </strong>
            </div>
          </div>
        ) : (
          <div
            data-testid="today-simple-threshold-summary"
            className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] flex items-baseline justify-between tabular-nums"
          >
            <span className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Threshold pace</span>
            <strong className="font-display text-[26px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
              {lt2Formatted}
            </strong>
          </div>
        )}
      </div>
    </div>
  );

  if (sectionMode === 'SECONDARY_ONLY') {
    return (
      <section className="px-4 bg-transparent">
        <button
          type="button"
          data-testid="today-training-details-toggle"
          aria-expanded={mobileDetailsOpen}
          onClick={() => setMobileDetailsOpen((prev) => !prev)}
          className="w-full min-h-[56px] py-3.5 border-b border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              Training details
            </div>
            <div className="text-[12px] text-[#57544D] dark:text-[#A39E93] mt-0.5">
              6-week trend · Impact · Zone mix · Race pace
            </div>
          </div>
          <span className="w-9 h-9 rounded-full bg-[#EDE9DF] dark:bg-[#222624] inline-flex items-center justify-center text-[#121413] dark:text-[#F6F3EC] shrink-0">
            {mobileDetailsOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {mobileDetailsOpen && (
          <div>
            {renderAnalyticsBand(true)}
            <div className="py-6 border-b border-[#CFC9BC] dark:border-[#2C312E]">
              <SpeedReservePaceRuler
                halfLabel={baselineHalf}
                tenKLabel={baseline10k}
                fiveKLabel={baseline5k}
                lt2Label={lt2Formatted}
                vdot={raceReport.vdot}
                weeklyMiles={weeklyMiles}
                weeklyVolumeText={weeklyDistanceLabel}
                plainLanguageMode={plainLanguageMode || true}
                mobileCompact
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      data-testid="today-readiness-panel"
      style={{
        backgroundImage: isHighImpact
          ? 'linear-gradient(135deg, rgba(184,58,36,0.065) 0%, transparent 48%)'
          : 'linear-gradient(135deg, rgba(30,77,54,0.065) 0%, transparent 48%)',
      }}
      className="px-4 sm:px-7 pt-5 sm:pt-7 pb-1 bg-[var(--mr-wb-surface)] rounded-none sm:rounded-2xl border-y sm:border border-[#DDD8CC] dark:border-[#2A2F2D] sm:shadow-[0_1px_2px_rgba(18,20,19,0.04),0_12px_28px_-18px_rgba(18,20,19,0.14)] overflow-hidden text-[#121413] dark:text-[#F6F3EC]"
    >
      <div className="mr-horizon-light-pipe" data-tone={horizonTone} aria-hidden="true" />
      {/* Band 1: Verdict Headline + Twin Horizontal Balance Beam */}
      <div
        data-tour-anchor="today-morning-readiness"
        className="grid grid-cols-1 lg:grid-cols-[1.05fr_1.25fr] gap-6 lg:gap-12 items-end pb-7 border-b border-[#DDD8CC] dark:border-[#2A2F2D]"
      >
        <div className="space-y-2.5">
          {renderReadinessHeader()}
          <h2 className="font-display font-extrabold text-[clamp(2.35rem,4.6vw,3.9rem)] leading-[0.94] tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]">
            {isCalibrating
              ? 'Calibrating your baseline.'
              : isHighImpact
                ? 'Smart recovery builds speed.'
                : 'Ready to roll today.'}
          </h2>
          {renderVerdictCopy(false)}
        </div>

        <TwinReadinessBalanceBeam
          readinessScore={productivity.readinessScore}
          legFreshnessPct={legFreshnessPct}
          impactAcwr={impactAcwr > 0 ? impactAcwr : null}
          isCalibrating={isCalibrating}
          hrvLatestMs={productivity.hrvLatestMs}
          hrv7dAvgMs={productivity.hrv7dAvgMs}
          sleepHours={productivity.sleepHoursLatest}
          sleepScore={productivity.sleepScoreLatest}
          rhrLatestBpm={productivity.rhrLatestBpm}
          plainLanguageMode={plainLanguageMode}
        />
      </div>

      {/* Band 2: 6-Column Canonical KPI Hairline Strip (40.5 - 36.2 = +4.3 exact!) */}
      <div className="grid grid-cols-3 lg:grid-cols-6 border-b border-[#E6E1D6] dark:border-[#252A28] tabular-nums">
        <div className="py-4 pr-3 lg:pr-4 border-r border-b lg:border-b-0 border-[#E6E1D6] dark:border-[#252A28] transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
            {plainLanguageMode ? 'Fitness' : 'Fitness (CTL)'}
          </div>
          <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
            {canonicalPmc.ctlText}
          </div>
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1">
            {productivity.ctlRamp7d >= 0
              ? `+${productivity.ctlRamp7d.toFixed(1)}`
              : productivity.ctlRamp7d.toFixed(1)}{' '}
            per week
          </div>
        </div>

        <div className="py-4 px-3 lg:px-4 border-r border-b lg:border-b-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
            {plainLanguageMode ? 'Fatigue' : 'Fatigue (ATL)'}
          </div>
          <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
            {canonicalPmc.atlText}
          </div>
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1">
            {productivity.acuteLoad7d} TSS (7d)
          </div>
        </div>

        <div className="py-4 pl-3 lg:px-4 lg:border-r border-b lg:border-b-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
            {plainLanguageMode ? 'Freshness' : 'Form (TSB)'}
          </div>
          <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
            {canonicalPmc.tsbText}
          </div>
          <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1">
            {canonicalPmc.equationLabel}
          </div>
        </div>

        {hasWearableBiometrics ? (
          <>
            <div className="py-4 pr-3 lg:px-4 border-r border-[#CFC9BC] dark:border-[#2C312E]">
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Overnight HRV</div>
              <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
                {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
              </div>
              <div
                data-testid="today-hrv-normal-corridor"
                className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1"
              >
                {hrvCorridorLow > 0 && hrvCorridorHigh > 0
                  ? `Normal ${hrvCorridorLow}-${hrvCorridorHigh}`
                  : 'Baseline'}
              </div>
            </div>

            <div className="py-4 px-3 lg:px-4 border-r border-[#CFC9BC] dark:border-[#2C312E]">
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Resting HR</div>
              <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
                {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : '—'}
              </div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1">
                {productivity.rhrDeltaBpm === 0
                  ? 'At baseline'
                  : `${productivity.rhrDeltaBpm > 0 ? '+' : ''}${productivity.rhrDeltaBpm} vs base`}
              </div>
            </div>

            <div className="py-4 pl-3 lg:pl-4">
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">Sleep</div>
              <div className="font-display font-extrabold text-[27px] sm:text-[34px] leading-none mt-1 whitespace-nowrap">
                {sleepFormatted}
              </div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] mt-1">
                {productivity.sleepScoreLatest > 0
                  ? `Score ${productivity.sleepScoreLatest}`
                  : 'Logged'}
              </div>
            </div>
          </>
        ) : (
          <div
            data-testid="strava-only-readiness-summary"
            className="col-span-3 py-4 lg:pl-4 flex flex-col justify-center gap-1"
          >
            <div className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
              Aerobic EF:{' '}
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
              </strong>{' '}
              · Drift:{' '}
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {durabilityStats.avgDrift != null ? `${durabilityStats.avgDrift.toFixed(1)}%` : '< 5%'}
              </strong>
            </div>
            {(onOpenDataSources || onOpenProfile) && (
              <button
                type="button"
                data-testid="circadian-link-wearable-btn"
                onClick={onOpenDataSources || onOpenProfile}
                className="self-start rounded-full px-3 py-1 bg-[#B83A24]/10 dark:bg-[#F07A65]/15 text-left text-[12px] font-semibold text-[#B83A24] dark:text-[#F07A65] hover:bg-[#B83A24]/18 transition-colors cursor-pointer"
              >
                Link Garmin, Wahoo, Polar, or Intervals.icu for overnight sleep &amp; HRV
              </button>
            )}
          </div>
        )}
      </div>

      {/* Band 3: 2-Column Open-Canvas Analytics */}
      {renderAnalyticsBand()}

      {/* Band 4: Speed Reserve & Race Projections Pace Ruler */}
      <div className="py-6 border-b border-[#CFC9BC] dark:border-[#2C312E]">
        <SpeedReservePaceRuler
          halfLabel={baselineHalf}
          tenKLabel={baseline10k}
          fiveKLabel={baseline5k}
          lt2Label={lt2Formatted}
          vdot={raceReport.vdot}
          weeklyMiles={weeklyMiles}
          weeklyVolumeText={weeklyDistanceLabel}
          plainLanguageMode={plainLanguageMode}
        />
      </div>
    </section>
  );
};
