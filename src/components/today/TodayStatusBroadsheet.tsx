import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from '../icons/PhosphorIcons';
import { computeLegFreshnessPct } from './ReadinessDualArcDial';
import { DomusReadinessDial } from './DomusReadinessDial';
import {
  LinearAcwrStrainCorridor,
  SpeedReservePaceRuler,
  TrackMaterialZoneRibbon,
} from './AtelierPhysiologyCharts';
import { TodayFitnessFreshnessBand } from './TodayFitnessFreshnessBand';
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
  PlannedWorkoutEvent,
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
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  sectionMode?: 'ALL' | 'READINESS_ONLY' | 'SECONDARY_ONLY';
  nextRaceKicker?: string | null;
  nextRaceCountdown?: { title: string; dateIso: string; days: number } | null;
  topCheckInControl?: React.ReactNode;
  desktopRightColumn?: React.ReactNode;
  butlerLine?: string | null;
  onOpenDataSources?: () => void;
  onOpenProfile?: () => void;
  onOpenProgress?: () => void;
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
  plannedEvents = [],
  athleteProfile,
  distanceUnit,
  plainLanguageMode = false,
  sectionMode = 'ALL',
  nextRaceKicker = null,
  nextRaceCountdown = null,
  topCheckInControl = null,
  desktopRightColumn = null,
  butlerLine = null,
  onOpenDataSources,
  onOpenProfile,
  onOpenProgress,
}) => {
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
    const hrvStateShort =
      productivity.hrvLatestMs > 0 && hrvCorridorLow > 0 && hrvCorridorHigh > 0
        ? productivity.hrvLatestMs < hrvCorridorLow
          ? 'Low'
          : productivity.hrvLatestMs > hrvCorridorHigh
            ? 'High'
            : 'Normal'
        : null;
    const shortVerdict = isCalibrating
      ? 'Learning your baseline — keep today light.'
      : isHighImpact
        ? 'Strong engine, heavy legs — favor an easy spin.'
        : butlerLine ||
          productivity.headlineWhy ||
          'Rested and aligned for today’s session.';
    const stateLabel = isCalibrating
      ? 'CALIBRATING'
      : isHighImpact
        ? legFreshnessPct !== null
          ? `HIGH IMPACT · Legs ${legFreshnessPct}%`
          : 'HIGH IMPACT'
        : legFreshnessPct !== null
          ? `READY · Legs ${legFreshnessPct}% fresh`
          : 'READY';

    return (
      <section
        data-testid="today-readiness-panel"
        className="border-b border-[#DDD8CC] dark:border-[#2A2F2D] px-4 pt-2.5 pb-3 bg-transparent text-[#121413] dark:text-[#F6F3EC] space-y-2"
      >
        <div className="mr-horizon-light-pipe" data-tone={horizonTone} aria-hidden="true" />
        {/* Slim Masthead + Compact Top Check-In Button */}
        <div className="w-full flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
          <span className="truncate font-mono">
            {todayKicker}
            {compactRaceTag ? ` · ${compactRaceTag}` : ''}
          </span>
          {topCheckInControl}
        </div>

        {/* Option A: Compact 68px Two-Tone Horological Micro-Dial + Verdict + Biometrics */}
        <div
          data-tour-anchor="today-morning-readiness"
          className="flex items-center gap-3.5"
        >
          <DomusReadinessDial
            compact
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
            sizePx={68}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                data-testid="morning-readiness-state-badge"
                className={`inline-flex items-center gap-1.5 text-[11.5px] font-bold tracking-[0.02em] ${
                  isCalibrating
                    ? 'text-[#57544D] dark:text-[#A39E93]'
                    : isHighImpact
                      ? 'text-[#9E2E1A] dark:text-[#F07A65]'
                      : 'text-[#1E4D36] dark:text-[#86EFAC]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isCalibrating
                      ? 'bg-[#8E887B]'
                      : isHighImpact
                        ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                        : 'bg-[#1E4D36] dark:bg-[#86EFAC]'
                  }`}
                />
                {stateLabel}
              </span>
            </div>

            <h1
              data-testid="readiness-guardrail-reconciliation"
              className="font-sans text-[13.5px] font-medium leading-snug text-[#121413] dark:text-[#F6F3EC] line-clamp-2"
            >
              {shortVerdict}
            </h1>

            {hasWearableBiometrics ? (
              <div className="text-[11.5px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93] flex flex-wrap items-center gap-x-1.5">
                {productivity.sleepHoursLatest > 0 && (
                  <span className="whitespace-nowrap">{productivity.sleepHoursLatest.toFixed(1)}h sleep</span>
                )}
                {productivity.rhrLatestBpm > 0 && (
                  <span className="whitespace-nowrap">· {productivity.rhrLatestBpm} bpm</span>
                )}
                {productivity.hrvLatestMs > 0 && (
                  <span className="whitespace-nowrap">
                    · {productivity.hrvLatestMs} ms{hrvStateShort ? ` ${hrvStateShort}` : ''}
                  </span>
                )}
              </div>
            ) : (
              <div
                data-testid="strava-only-readiness-summary"
                className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums"
              >
                <span className="text-[#57544D] dark:text-[#A39E93]">
                  Fresh <strong className="text-[#121413] dark:text-[#F6F3EC]">{canonicalPmc.tsbText}</strong> · Fit <strong className="text-[#121413] dark:text-[#F6F3EC]">{canonicalPmc.ctlText}</strong>
                </span>
                {(onOpenDataSources || onOpenProfile) && (
                  <button
                    type="button"
                    data-testid="circadian-link-wearable-btn"
                    onClick={onOpenDataSources || onOpenProfile}
                    className="rounded-full px-2.5 py-0.5 bg-[#B83A24]/10 text-[11px] font-semibold text-[#9E2E1A] dark:text-[#F07A65] cursor-pointer whitespace-nowrap"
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
    <div
      className={
        mobileCompact
          ? 'border-b border-[#CFC9BC] dark:border-[#2C312E]'
          : 'grid grid-cols-1 xl:grid-cols-[1.32fr_1fr] border-b border-[#CFC9BC] dark:border-[#2C312E]'
      }
    >
      {!mobileCompact && (
        <div className="py-6 xl:pr-8 xl:border-r border-b xl:border-b-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <TodayFitnessFreshnessBand
            wellnessDays={wellnessDays}
            ctl={canonicalPmc.ctl}
            atl={canonicalPmc.atl}
            tsb={canonicalPmc.tsb}
            ctlRamp7d={productivity.ctlRamp7d}
            plainLanguageMode={plainLanguageMode}
            onOpenProgress={onOpenProgress}
          />
        </div>
      )}

      <div
        data-tour-anchor="today-zone-mix"
        className={`py-6 ${mobileCompact ? '' : 'xl:pl-8'} flex flex-col gap-7`}
      >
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
      <section className="px-4 pb-24 bg-transparent">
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
              Impact · Zone mix · Race pace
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
      className="px-4 sm:px-5 pt-4 pb-2 bg-[var(--mr-wb-surface)] rounded-none sm:rounded-2xl border-y sm:border border-[#DDD8CC] dark:border-[#2A2F2D] overflow-hidden text-[#121413] dark:text-[#F6F3EC]"
    >
      <div className="mr-horizon-light-pipe" data-tone={horizonTone} aria-hidden="true" />

      {/* Band 1: High-Density 6-Column Horological Readiness & Calibration Strip (mirrors Mobile Option A!) */}
      <div
        data-tour-anchor="today-morning-readiness"
        className="grid grid-cols-1 lg:grid-cols-[1.65fr_repeat(5,minmax(0,1fr))] items-center border-b border-[#DDD8CC] dark:border-[#2A2F2D] pb-3.5 gap-y-3 lg:gap-y-0 tabular-nums"
      >
        {/* Col 1: 62px Two-Tone Horological Micro-Dial + Verdict */}
        <div
          aria-label="Morning Readiness"
          className="flex items-center gap-3.5 lg:pr-4 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D] min-w-0"
        >
          <DomusReadinessDial
            compact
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
            sizePx={62}
          />
          <div className="min-w-0 space-y-0.5">
            <span
              data-testid="morning-readiness-state-badge"
              className={`inline-flex items-center gap-1.5 text-[12px] font-bold ${
                isHighImpact
                  ? 'text-[#8F2414] dark:text-[#F07A65]'
                  : 'text-[#1E4D36] dark:text-[#86EFAC]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isHighImpact
                    ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                    : 'bg-[#1E4D36] dark:bg-[#86EFAC]'
                }`}
              />
              {isCalibrating
                ? 'Calibrating'
                : isHighImpact
                  ? `High impact · Legs ${legFreshnessPct ?? '—'}%${impactAcwr > 0 ? ` (${impactAcwr.toFixed(2)}×)` : ''}`
                  : `READY · Legs ${legFreshnessPct ?? '—'}%`}
            </span>
            <p
              data-testid="readiness-guardrail-reconciliation"
              className="text-[12px] leading-snug text-[#524E46] dark:text-[#C8C2B6] line-clamp-2"
            >
              {isCalibrating
                ? 'Calibrating baseline — keep today light.'
                : isHighImpact
                  ? 'Strong engine, heavy legs — favor an easy spin.'
                  : productivity.headlineWhy || 'Recovery and load are aligned.'}
            </p>
          </div>
        </div>

        {hasWearableBiometrics ? (
          <>
            <div className="lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D]">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">Overnight HRV</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
              </div>
              <div
                data-testid="today-hrv-normal-corridor"
                className="text-[11px] text-[#1E4D36] dark:text-[#86EFAC] whitespace-nowrap"
              >
                {hrvCorridorLow > 0 && hrvCorridorHigh > 0 ? `Normal ${hrvCorridorLow}–${hrvCorridorHigh}` : 'Baseline'}
              </div>
            </div>

            <div className="lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D]">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">Resting HR</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : '—'}
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                {productivity.rhrDeltaBpm === 0
                  ? 'At baseline'
                  : `${productivity.rhrDeltaBpm > 0 ? '+' : ''}${productivity.rhrDeltaBpm} vs base`}
              </div>
            </div>

            <div className="lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D]">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">Sleep</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {sleepFormatted}
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                {productivity.sleepScoreLatest > 0 ? `Score ${productivity.sleepScoreLatest}` : 'Logged'}
              </div>
            </div>
          </>
        ) : (
          <div
            data-testid="strava-only-readiness-summary"
            className="lg:col-span-3 lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D] flex flex-col justify-center gap-1"
          >
            <div className="text-[12px] text-[#524E46] dark:text-[#A39E93]">
              Aerobic EF: <strong className="text-[#121413] dark:text-[#F6F3EC]">{durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}</strong>
              {' · '}Drift: <strong className="text-[#121413] dark:text-[#F6F3EC]">{durabilityStats.avgDrift != null ? `${durabilityStats.avgDrift.toFixed(1)}%` : '< 5%'}</strong>
            </div>
            {(onOpenDataSources || onOpenProfile) && (
              <button
                type="button"
                data-testid="circadian-link-wearable-btn"
                onClick={onOpenDataSources || onOpenProfile}
                className="self-start rounded-full px-2.5 py-0.5 bg-[#B83A24]/10 text-[11px] font-semibold text-[#B83A24] dark:text-[#F07A65] cursor-pointer"
              >
                + Link sleep &amp; HRV wearable
              </button>
            )}
          </div>
        )}

        {!plainLanguageMode ? (
          <div
            data-testid="today-pro-calibration-anchors"
            className="lg:col-span-2 grid grid-cols-2 items-center"
          >
            <div className="lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D]">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">Threshold</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {lt2Formatted}
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                LTHR {athleteProfile?.runLthr || athleteProfile?.lthr || 175} bpm
              </div>
            </div>
            <div className="lg:pl-3.5">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">
                {showCyclingFtpAnchor ? 'Cycling FTP' : '7d Load & EF'}
              </div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {showCyclingFtpAnchor
                  ? athleteProfile?.ftp ? `${athleteProfile.ftp} W` : '—'
                  : weeklyDistanceLabel}
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                {productivity.acuteLoad7d} TSS · EF {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
              </div>
            </div>
          </div>
        ) : (
          <div
            data-testid="today-simple-threshold-summary"
            className="lg:col-span-2 grid grid-cols-2 items-center"
          >
            <div className="lg:px-3.5 lg:border-r border-[#DDD8CC] dark:border-[#2A2F2D]">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">Threshold pace</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {lt2Formatted}
              </div>
            </div>
            <div className="lg:pl-3.5">
              <div className="text-[11px] font-medium text-[#57544D] dark:text-[#A39E93]">7d Volume</div>
              <div className="font-display text-[22px] font-semibold leading-tight mt-0.5 whitespace-nowrap">
                {weeklyDistanceLabel}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Band 2: High-Density 62% / 38% Command Workbench */}
      <div className={desktopRightColumn ? 'grid grid-cols-1 xl:grid-cols-[1.58fr_1fr] items-stretch' : ''}>
        <div className={desktopRightColumn ? 'min-w-0 xl:pr-6 xl:border-r border-[#DDD8CC] dark:border-[#2A2F2D]' : 'min-w-0'}>
          <div className="py-4">
            <TodayFitnessFreshnessBand
              wellnessDays={wellnessDays}
              activities={activities}
              plannedEvents={plannedEvents}
              nextRaceCountdown={nextRaceCountdown}
              ctl={canonicalPmc.ctl}
              atl={canonicalPmc.atl}
              tsb={canonicalPmc.tsb}
              ctlRamp7d={productivity.ctlRamp7d}
              plainLanguageMode={plainLanguageMode}
              onOpenProgress={onOpenProgress}
            />
          </div>

          <div
            data-tour-anchor="today-zone-mix"
            className="grid grid-cols-1 md:grid-cols-2 gap-5 py-4 border-t border-[#DDD8CC] dark:border-[#2A2F2D]"
          >
            {!plainLanguageMode && strainChannels.length > 0 && (
              <LinearAcwrStrainCorridor channels={strainChannels} />
            )}
            <div className={plainLanguageMode || strainChannels.length === 0 ? 'md:col-span-2' : ''}>
              <TrackMaterialZoneRibbon
                zones={zoneMixData.zones}
                easyPct={zoneMixData.easyPct}
                modPct={zoneMixData.modPct}
                hardPct={zoneMixData.hardPct}
                totalMins={zoneMixData.totalMins}
                plainLanguageMode={plainLanguageMode}
              />
            </div>
          </div>

          <div className="py-4 border-t border-[#DDD8CC] dark:border-[#2A2F2D]">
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
        </div>

        {desktopRightColumn && (
          <div className="min-w-0 xl:pl-6 py-4 border-t xl:border-t-0 border-[#DDD8CC] dark:border-[#2A2F2D] flex flex-col gap-4">
            {desktopRightColumn}
          </div>
        )}
      </div>
    </section>
  );
};
