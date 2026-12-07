import React, { useMemo, useState } from 'react';
import { ReadinessDualArcDial, computeLegFreshnessPct } from './ReadinessDualArcDial';
import { STANDARD_ZONE_COLORS } from '../../physiology/zoneColors';
import { formatPace, formatStopwatch } from '../../utils/formatters';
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
  onOpenDataSources?: () => void;
  onOpenProfile?: () => void;
}

function estimateRaceTimes(thresholdPaceSecsPerKm: number) {
  const lt = thresholdPaceSecsPerKm >= 150 && thresholdPaceSecsPerKm <= 480 ? thresholdPaceSecsPerKm : 228;
  // Jack Daniels / Riegel-calibrated projections from LT2 pace
  const t5k = Math.round(lt * 0.945 * 5);
  const t10k = Math.round(lt * 0.985 * 10);
  const tHalf = Math.round(lt * 1.038 * 21.0975);
  // Approximate VDOT from 5K speed (m/min)
  const v = 5000 / (t5k / 60);
  const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const pctMax = 0.8 + 0.1894393 * Math.exp(-0.012778 * (t5k / 60)) + 0.2989558 * Math.exp(-0.1932605 * (t5k / 60));
  const vdot = Math.max(30, Math.min(85, vo2 / Math.max(0.75, pctMax)));
  return {
    t5k: formatStopwatch(t5k),
    t10k: formatStopwatch(t10k),
    tHalf: formatStopwatch(tHalf),
    vdot: vdot.toFixed(1),
  };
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

  // Compact 42-day PMC points from wellnessDays + daily TSS from activities
  const pmcSeries = useMemo(() => {
    const loadByDate = new Map<string, number>();
    for (const a of activities) {
      const d = (a.startDateLocal || '').slice(0, 10);
      if (!d) continue;
      loadByDate.set(d, (loadByDate.get(d) || 0) + (a.trainingLoad || 0));
    }
    const slice = wellnessDays.slice(-42);
    return slice.map((w) => ({
      date: w.date,
      ctl: Number((w.ctl || 0).toFixed(1)),
      atl: Number((w.atl || 0).toFixed(1)),
      tsb: Number((w.tsb || 0).toFixed(1)),
      tss: Math.round(loadByDate.get(w.date) || 0),
    }));
  }, [wellnessDays, activities]);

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

  const racePreds = useMemo(
    () => estimateRaceTimes(athleteProfile?.thresholdPaceSecsPerKm || 228),
    [athleteProfile?.thresholdPaceSecsPerKm]
  );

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

  return (
    <section
      data-testid="today-readiness-panel"
      className="grid grid-cols-1 xl:grid-cols-[1.05fr_1.25fr_1.05fr] gap-2.5 items-stretch"
    >
      {/* COL 1: Morning Readiness (Same-Polarity Rings) + Biometrics + Aerobic Durability */}
      <div className="mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3.5 flex flex-col justify-between gap-3">
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]">
            <h2 className="font-display font-bold uppercase tracking-[0.015em] text-lg text-ap-ink dark:text-ap-chalk">
              Morning Readiness
            </h2>
            <span
              data-testid="morning-readiness-state-badge"
              className={`font-mono text-[11px] font-bold ${
                isHighImpact
                  ? 'text-[#B83A24] dark:text-[#FCA5A5]'
                  : 'text-[#1E4D36] dark:text-[#34D399]'
              }`}
            >
              {isCalibrating
                ? 'Calibrating'
                : isHighImpact
                  ? `High Impact · ${impactAcwr.toFixed(2)}×`
                  : 'Ready'}
            </span>
          </div>

          <div className="flex items-center gap-3.5">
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
            <div className="min-w-0 flex-1 space-y-1.5">
              <p
                data-testid="readiness-guardrail-reconciliation"
                className="text-xs font-medium text-ap-ink dark:text-ap-chalk leading-snug"
              >
                {isHighImpact
                  ? `Engine is primed (${productivity.readinessScore}%), but 7d leg impact is ${impactAcwr.toFixed(2)}× normal — protect lower legs today.`
                  : productivity.headlineWhy || 'Autonomic recovery and recent load are aligned for today’s session.'}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] text-ap-muted dark:text-ap-muted-dark">
                <span>
                  <span className="text-[#1E4D36] dark:text-[#34D399]">●</span> Engine{' '}
                  {isCalibrating ? '—' : `${productivity.readinessScore}%`}
                </span>
                {legFreshnessPct !== null && (
                  <span>
                    <span className={legFreshnessPct < 45 ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                      ●
                    </span>{' '}
                    Legs {legFreshnessPct}% ({impactAcwr.toFixed(2)}×)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Hairline Autonomic + Durability Ledger (Zero Nested Inset Boxes) */}
        <div className="space-y-2.5">
          {hasWearableBiometrics ? (
            <div className="grid grid-cols-3 divide-x divide-[var(--mr-wb-hairline)] border-y border-[var(--mr-wb-hairline)] py-2 font-mono tabular-nums">
              <div className="pr-2">
                <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">HRV</div>
                <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
                </div>
                {productivity.hrv7dAvgMs > 0 && (
                  <div className="text-[10px] text-ap-muted">7d avg {productivity.hrv7dAvgMs}</div>
                )}
              </div>
              <div className="px-2.5">
                <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">Sleep</div>
                <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.sleepHoursLatest > 0 ? `${productivity.sleepHoursLatest}h` : '—'}
                </div>
                {productivity.sleepScoreLatest > 0 && (
                  <div className="text-[10px] text-ap-muted">Score {productivity.sleepScoreLatest}</div>
                )}
              </div>
              <div className="pl-2.5">
                <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">Resting HR</div>
                <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : '—'}
                </div>
                <div className="text-[10px] text-ap-muted">
                  {productivity.rhrDeltaBpm === 0
                    ? 'At base'
                    : `${productivity.rhrDeltaBpm > 0 ? '+' : ''}${productivity.rhrDeltaBpm} vs base`}
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="strava-only-readiness-summary"
              className="border-y border-[var(--mr-wb-hairline)] py-2 space-y-1.5"
            >
              <div className="grid grid-cols-3 divide-x divide-[var(--mr-wb-hairline)] font-mono tabular-nums">
                <div className="pr-2">
                  <div className="font-sans text-[10px] uppercase text-ap-muted">Form</div>
                  <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                  </div>
                </div>
                <div className="px-2.5">
                  <div className="font-sans text-[10px] uppercase text-ap-muted">Fitness</div>
                  <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    {productivity.ctl.toFixed(0)}
                  </div>
                </div>
                <div className="pl-2.5">
                  <div className="font-sans text-[10px] uppercase text-ap-muted">7d Load</div>
                  <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    {productivity.acuteLoad7d}
                  </div>
                </div>
              </div>
              {(onOpenDataSources || onOpenProfile) && (
                <button
                  type="button"
                  data-testid="circadian-link-wearable-btn"
                  onClick={onOpenDataSources || onOpenProfile}
                  className="text-left text-[11px] font-medium text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk underline underline-offset-2 cursor-pointer"
                >
                  Link Garmin, Wahoo, Polar, or Intervals.icu for overnight sleep &amp; HRV →
                </button>
              )}
            </div>
          )}

          {/* Aerobic Durability & Efficiency Row */}
          <div className="grid grid-cols-2 divide-x divide-[var(--mr-wb-hairline)] font-mono tabular-nums text-xs">
            <div className="pr-2.5">
              <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">
                Aerobic Efficiency (EF)
              </div>
              <div className="font-bold text-ap-ink dark:text-ap-chalk mt-0.5">
                {durabilityStats.avgEf ? durabilityStats.avgEf.toFixed(2) : '—'}
                {typeof productivity.efDeltaPct === 'number' && (
                  <span
                    className={`ml-1.5 text-[10px] ${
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
            <div className="pl-2.5">
              <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">
                Cardiac Drift (Pa:Hr)
              </div>
              <div className="font-bold text-ap-ink dark:text-ap-chalk mt-0.5">
                {durabilityStats.avgDrift != null ? `${durabilityStats.avgDrift.toFixed(1)}%` : '< 5%'}
                <span className="ml-1.5 font-sans text-[10px] font-normal text-ap-muted">
                  {durabilityStats.avgDrift != null && durabilityStats.avgDrift > 5 ? 'Drifting' : 'Durable'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* COL 2: Fitness, Interactive 42d PMC Scrub, 3-Channel Strain & Race Predictions */}
      <div className="mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3.5 flex flex-col justify-between gap-3">
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]">
            <h2 className="font-display font-bold uppercase tracking-[0.015em] text-lg text-ap-ink dark:text-ap-chalk">
              Fitness, Strain &amp; Race Readiness
            </h2>
            <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark">
              {productivity.ctlRamp7d >= 0 ? `+${productivity.ctlRamp7d.toFixed(1)}` : productivity.ctlRamp7d.toFixed(1)} CTL/wk
            </span>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[var(--mr-wb-hairline)] font-mono tabular-nums">
            <div className="pr-2">
              <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">Fitness (CTL)</div>
              <div className="font-display text-2xl font-extrabold text-ap-ink dark:text-ap-chalk leading-none mt-0.5">
                {productivity.ctl.toFixed(0)}
              </div>
              <div className="text-[10px] text-ap-muted mt-0.5">
                {orthopedicSummary
                  ? `Impact ${orthopedicSummary.impactAcwr.toFixed(2)}× · Central ${orthopedicSummary.centralAcwr.toFixed(2)}×`
                  : '42d avg'}
              </div>
            </div>
            <div className="px-2.5">
              <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">Fatigue (ATL)</div>
              <div className="font-display text-2xl font-extrabold text-ap-ink dark:text-ap-chalk leading-none mt-0.5">
                {Math.round(wellnessDays[wellnessDays.length - 1]?.atl || productivity.ctl)}
              </div>
              <div className="text-[10px] text-ap-muted mt-0.5">7d: {productivity.acuteLoad7d} TSS</div>
            </div>
            <div className="pl-2.5">
              <div className="font-sans text-[10px] uppercase tracking-wider text-ap-muted">Form (TSB)</div>
              <div className="font-display text-2xl font-extrabold text-ap-ink dark:text-ap-chalk leading-none mt-0.5">
                {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
              </div>
              <div className="text-[10px] text-ap-muted mt-0.5">
                {productivity.tsb >= 5 ? 'Fresh' : productivity.tsb >= -10 ? 'Optimal' : 'Building'}
              </div>
            </div>
          </div>

          {/* 42-Day Interactive Scrub PMC Chart (Zero Floating Occlusion — Updates Inline Header!) */}
          {pmcSeries.length >= 2 && (() => {
            const maxVal = Math.max(25, ...pmcSeries.map((p) => Math.max(p.ctl, p.atl)));
            const maxTss = Math.max(50, ...pmcSeries.map((p) => p.tss));
            const w = 420;
            const h = 72;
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
              <div className="pt-1 border-t border-[var(--mr-wb-hairline)] space-y-1">
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {activePmcPoint ? (
                    <span className="text-ap-ink dark:text-ap-chalk font-semibold">
                      {activePmcPoint.date} · CTL {activePmcPoint.ctl} · ATL {activePmcPoint.atl} · Form{' '}
                      {activePmcPoint.tsb > 0 ? `+${activePmcPoint.tsb}` : activePmcPoint.tsb}
                      {activePmcPoint.tss > 0 ? ` · ${activePmcPoint.tss} TSS` : ''}
                    </span>
                  ) : (
                    <span>42-Day Load Trajectory</span>
                  )}
                  <span>42d</span>
                </div>
                <svg
                  data-testid="today-pmc-scrub-chart"
                  viewBox={`0 0 ${w} ${h}`}
                  className="w-full h-[72px] block cursor-crosshair select-none"
                  onMouseLeave={() => setHoveredPmcIdx(null)}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    setHoveredPmcIdx(Math.round(frac * (pmcSeries.length - 1)));
                  }}
                >
                  {pmcSeries.map((p, i) =>
                    p.tss > 0 ? (
                      <rect
                        key={p.date}
                        x={xAt(i) - 2}
                        y={h - 4 - (p.tss / maxTss) * (h - 18)}
                        width="4"
                        height={Math.max(2, (p.tss / maxTss) * (h - 18))}
                        rx="1"
                        fill="#2563EB"
                        fillOpacity="0.24"
                      />
                    ) : null
                  )}
                  <path d={ctlPath} fill="none" stroke="#1E4D36" strokeWidth="2" />
                  <path d={atlPath} fill="none" stroke="#EF4444" strokeWidth="1.4" strokeOpacity="0.85" />
                  {hoveredPmcIdx !== null && (
                    <>
                      <line
                        x1={activeX}
                        y1="2"
                        x2={activeX}
                        y2={h - 4}
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        className="text-ap-ink/50 dark:text-ap-chalk/50"
                      />
                      <circle
                        cx={activeX}
                        cy={yAt(pmcSeries[activeIdx].ctl)}
                        r="3"
                        fill="#1E4D36"
                        stroke="#FCFBF7"
                        strokeWidth="1.5"
                      />
                    </>
                  )}
                </svg>
              </div>
            );
          })()}

          {/* 3-Channel Strain Gauges with Calibrated 0.8-1.2x Safe Corridor Bracket */}
          {strainChannels.length > 0 && (
            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--mr-wb-hairline)] font-mono tabular-nums">
              {strainChannels.map((ch) => {
                const pct = Math.max(6, Math.min(100, (ch.val / 2.2) * 100));
                const color = ch.val >= 1.5 ? '#EF4444' : ch.val >= 1.3 ? '#F59E0B' : '#10B981';
                return (
                  <div key={ch.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-sans text-ap-muted">{ch.label}</span>
                      <span className="font-bold" style={{ color }}>
                        {ch.val.toFixed(2)}×
                      </span>
                    </div>
                    <div className="relative h-1.5 rounded-full bg-black/10 dark:bg-white/10">
                      {/* Safe 0.8-1.2x corridor marker (36%..55%) */}
                      <div
                        className="absolute -top-0.5 bottom-[-2px] border-x border-[#121413]/40 dark:border-white/40 pointer-events-none"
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

        {/* Hairline Race Readiness & VDOT Projection Strip */}
        <div className="grid grid-cols-4 divide-x divide-[var(--mr-wb-hairline)] border-t border-[var(--mr-wb-hairline)] pt-2 font-mono tabular-nums">
          <div className="pr-2">
            <div className="font-sans text-[10px] uppercase text-ap-muted">Est. 5K</div>
            <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">{racePreds.t5k}</div>
          </div>
          <div className="px-2">
            <div className="font-sans text-[10px] uppercase text-ap-muted">Est. 10K</div>
            <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">{racePreds.t10k}</div>
          </div>
          <div className="px-2">
            <div className="font-sans text-[10px] uppercase text-ap-muted">Half Mar</div>
            <div className="text-sm font-bold text-ap-ink dark:text-ap-chalk">{racePreds.tHalf}</div>
          </div>
          <div className="pl-2">
            <div className="font-sans text-[10px] uppercase text-ap-muted">VDOT</div>
            <div className="text-sm font-bold text-[#1E4D36] dark:text-[#34D399]">{racePreds.vdot}</div>
          </div>
        </div>
      </div>

      {/* COL 3: Standardized Z1-Z6 Zone Mix + Calibration Anchors */}
      <div className="mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3.5 flex flex-col justify-between gap-3">
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]">
            <h2 className="font-display font-bold uppercase tracking-[0.015em] text-lg text-ap-ink dark:text-ap-chalk">
              7-Day Zone Mix
            </h2>
            <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {easyPct} / {modPct} / {hardPct}
            </span>
          </div>

          <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
            {sevenDayZones.map((z, idx) => (
              <div
                key={z.code}
                onMouseEnter={() => setHoveredZoneIdx(idx)}
                onMouseLeave={() => setHoveredZoneIdx((prev) => (prev === idx ? null : prev))}
                className={`grid grid-cols-[26px_64px_1fr_44px] items-center gap-2 py-0.5 rounded transition-colors ${
                  hoveredZoneIdx === idx ? 'bg-[var(--mr-wb-inset)] px-1 -mx-1' : ''
                }`}
              >
                <span className="font-bold" style={{ color: z.color }}>
                  {z.code}
                </span>
                <span className="font-sans text-[11px] text-ap-muted truncate">{z.name}</span>
                <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(z.pct > 0 ? 4 : 0, z.pct)}%`,
                      backgroundColor: z.color,
                    }}
                  />
                </div>
                <span className="text-right font-semibold text-ap-ink dark:text-ap-chalk">
                  {hoveredZoneIdx === idx ? `${z.pct}%` : `${z.mins}m`}
                </span>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark leading-snug pt-1 border-t border-[var(--mr-wb-hairline)]">
            {easyPct < 65
              ? `${easyPct}% easy (Z1–Z2) vs 70–80% target — add low-aerobic volume to widen base.`
              : `${easyPct}% easy aerobic base (Z1–Z2) with ${modPct + hardPct}% quality work.`}
          </p>
        </div>

        {/* Flat 1px-Ruled Calibration Ledger */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--mr-wb-hairline)] border-t border-[var(--mr-wb-hairline)] font-mono text-[11px] tabular-nums">
          <div className="pt-2 pr-2.5 flex items-baseline justify-between">
            <span className="font-sans text-ap-muted">LT2 Pace</span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {athleteProfile?.thresholdPaceSecsPerKm
                ? formatPace(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)
                : '—'}
            </strong>
          </div>
          <div className="pt-2 pl-2.5 flex items-baseline justify-between">
            <span className="font-sans text-ap-muted">LTHR</span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {athleteProfile?.runLthr || athleteProfile?.lthr || 175} bpm
            </strong>
          </div>
          <div className="pt-2 pr-2.5 flex items-baseline justify-between">
            <span className="font-sans text-ap-muted">Outdoor FTP</span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {athleteProfile?.ftp || 250} W
            </strong>
          </div>
          <div className="pt-2 pl-2.5 flex items-baseline justify-between">
            <span className="font-sans text-ap-muted">VO2max</span>
            <strong className="text-ap-ink dark:text-ap-chalk">
              {athleteProfile?.vo2MaxRunning || athleteProfile?.vo2MaxCycling || '—'}
            </strong>
          </div>
        </div>
      </div>
    </section>
  );
};
