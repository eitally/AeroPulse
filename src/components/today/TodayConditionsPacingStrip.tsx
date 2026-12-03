import React, { useEffect, useMemo, useState } from 'react';
import { DistanceUnit } from '../../types';
import { computeTrackEnvironmentSplitAdjustment } from '../../physiology/trackEnvironmentPhysics';
import { ChevronDown, ChevronUp, Flame, Gauge, Sun } from '../icons/PhosphorIcons';

interface TodayConditionsPacingStripProps {
  baseThresholdPaceSecsPerKm: number;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  onMultiplierChange?: (multiplier: number, summaryLabel: string | null) => void;
}

interface ConditionPreset {
  id: string;
  label: string;
  airTempF: number;
  dewPointF: number;
  altitudeFt: number;
}

const CONDITION_PRESETS: ConditionPreset[] = [
  { id: 'cool', label: 'Cool 58°F', airTempF: 58, dewPointF: 46, altitudeFt: 0 },
  { id: 'mild', label: 'Mild 68°F', airTempF: 68, dewPointF: 54, altitudeFt: 0 },
  { id: 'humid', label: 'Humid 84°F', airTempF: 84, dewPointF: 71, altitudeFt: 0 },
  { id: 'altitude', label: 'Boulder 5,400ft', airTempF: 64, dewPointF: 40, altitudeFt: 5400 },
];

function formatPaceDisplay(secsPerKm: number, unit: DistanceUnit): string {
  const secs = unit === 'mi' ? Math.round(secsPerKm * 1.609344) : Math.round(secsPerKm);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, '0')}/${unit}`;
}

function format400mSplit(secsPerKm: number): string {
  const secs400 = secsPerKm * 0.4;
  const mins = Math.floor(secs400 / 60);
  const rem = secs400 % 60;
  return mins > 0
    ? `${mins}:${rem.toFixed(1).padStart(4, '0')}`
    : `${secs400.toFixed(1)}s`;
}

export const TodayConditionsPacingStrip: React.FC<TodayConditionsPacingStripProps> = ({
  baseThresholdPaceSecsPerKm,
  distanceUnit,
  plainLanguageMode = false,
  onMultiplierChange,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [airTempF, setAirTempF] = useState<number>(64);
  const [dewPointF, setDewPointF] = useState<number>(50);
  const [altitudeFt, setAltitudeFt] = useState<number>(0);

  const safeBasePaceKm =
    baseThresholdPaceSecsPerKm >= 150 && baseThresholdPaceSecsPerKm <= 540
      ? baseThresholdPaceSecsPerKm
      : 228;

  const adjustment = useMemo(() => {
    const base400mSecs = safeBasePaceKm * 0.4;
    const altitudeMeters = Math.round(altitudeFt * 0.3048);
    const res = computeTrackEnvironmentSplitAdjustment({
      baseTargetSplitSecs: base400mSecs,
      repDistanceMeters: 400,
      baseRestDurationSecs: 90,
      zoneCode: 'T',
      isIntervalSession: false,
      environment: {
        lane: 1,
        facility: 'OUTDOOR_400M',
        airTempF,
        dewPointF,
        altitudeMeters,
      },
    });
    const adjustedPaceSecsPerKm = safeBasePaceKm * res.combinedSplitMultiplier;
    const totalSlowdownPct = Number(((res.combinedSplitMultiplier - 1) * 100).toFixed(1));
    // Practical sweat fluid & sodium estimator from Hadley thermal load
    const hadleySum = airTempF + dewPointF;
    const fluidMlPerHr =
      hadleySum <= 110
        ? 450
        : hadleySum <= 135
          ? 650
          : hadleySum <= 155
            ? 850
            : 1050;
    const sodiumMgPerHr =
      hadleySum <= 110
        ? 350
        : hadleySum <= 135
          ? 550
          : hadleySum <= 155
            ? 750
            : 950;
    return {
      ...res,
      adjustedPaceSecsPerKm,
      totalSlowdownPct,
      fluidMlPerHr,
      sodiumMgPerHr,
    };
  }, [safeBasePaceKm, airTempF, dewPointF, altitudeFt]);

  const basePaceLabel = formatPaceDisplay(safeBasePaceKm, distanceUnit);
  const adjPaceLabel = formatPaceDisplay(adjustment.adjustedPaceSecsPerKm, distanceUnit);
  const adj400Label = format400mSplit(adjustment.adjustedPaceSecsPerKm);
  const hasPenalty = adjustment.totalSlowdownPct > 0.2;

  useEffect(() => {
    if (!onMultiplierChange) return;
    if (hasPenalty) {
      onMultiplierChange(
        adjustment.combinedSplitMultiplier,
        `+${adjustment.totalSlowdownPct}% (${airTempF}°F/${dewPointF}°F${altitudeFt >= 1000 ? ` · ${altitudeFt.toLocaleString()}ft` : ''})`
      );
    } else {
      onMultiplierChange(1, null);
    }
  }, [
    onMultiplierChange,
    hasPenalty,
    adjustment.combinedSplitMultiplier,
    adjustment.totalSlowdownPct,
    airTempF,
    dewPointF,
    altitudeFt,
  ]);

  return (
    <div
      data-testid="today-conditions-pacing-strip"
      className="rounded-lg border border-ap-frame/30 dark:border-ap-edge-dark bg-ap-chalk/70 dark:bg-ap-turf/70 px-3 py-1.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="today-conditions-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex flex-wrap items-center gap-1.5 text-left text-2xs font-mono tabular-nums cursor-pointer min-h-[44px] sm:min-h-[30px]"
        >
          <Sun className="w-3.5 h-3.5 text-ap-clay dark:text-ap-volt shrink-0" />
          <span className="font-bold text-ap-ink dark:text-ap-chalk">
            {plainLanguageMode ? 'Weather & Altitude Pace' : 'Conditions Pace'}
          </span>
          <span className="text-ap-muted dark:text-ap-muted-dark">
            {airTempF}°F / {dewPointF}°F dew
            {altitudeFt >= 1000 ? ` · ${altitudeFt.toLocaleString()}ft` : ''}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded font-bold ${
              adjustment.heatAbortTriggered
                ? 'ap-status-strained'
                : hasPenalty
                  ? 'ap-status-caution'
                  : 'ap-status-prime'
            }`}
          >
            {adjustment.heatAbortTriggered
              ? 'Heat Abort (>180)'
              : hasPenalty
                ? `${basePaceLabel} → ${adjPaceLabel} (+${adjustment.totalSlowdownPct}% · ${adj400Label}/400m)`
                : `Optimal · ${basePaceLabel} (${adj400Label}/400m)`}
          </span>
          <span className="inline-flex items-center gap-0.5 text-ap-cobalt dark:text-ap-volt font-semibold">
            <span>{expanded ? 'Hide' : 'Adjust'}</span>
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </span>
        </button>
      </div>

      {expanded && (
        <div className="pt-2 border-t border-ap-frame/25 dark:border-ap-edge-dark space-y-2.5 text-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {CONDITION_PRESETS.map((preset) => {
              const active =
                airTempF === preset.airTempF &&
                dewPointF === preset.dewPointF &&
                altitudeFt === preset.altitudeFt;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setAirTempF(preset.airTempF);
                    setDewPointF(preset.dewPointF);
                    setAltitudeFt(preset.altitudeFt);
                  }}
                  className={`px-2 py-1 rounded-md font-mono font-semibold transition-colors cursor-pointer min-h-[32px] ${
                    active
                      ? 'bg-ap-ink text-ap-chalk dark:bg-ap-volt dark:text-ap-volt-ink'
                      : 'ap-card-inset text-ap-ink dark:text-ap-chalk hover:opacity-90'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
            <label className="space-y-0.5">
              <span className="block text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Air (°F)
              </span>
              <input
                type="number"
                min={20}
                max={115}
                value={airTempF}
                onChange={(e) => setAirTempF(Math.max(20, Math.min(115, Number(e.target.value) || 64)))}
                className="w-full min-h-[36px] rounded-md border border-ap-frame/40 dark:border-ap-edge-dark bg-white dark:bg-ap-asphalt px-2 py-1 text-xs font-bold text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Dewpt (°F)
              </span>
              <input
                type="number"
                min={10}
                max={85}
                value={dewPointF}
                onChange={(e) => setDewPointF(Math.max(10, Math.min(85, Number(e.target.value) || 50)))}
                className="w-full min-h-[36px] rounded-md border border-ap-frame/40 dark:border-ap-edge-dark bg-white dark:bg-ap-asphalt px-2 py-1 text-xs font-bold text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Elev (ft)
              </span>
              <input
                type="number"
                min={0}
                max={12000}
                step={250}
                value={altitudeFt}
                onChange={(e) => setAltitudeFt(Math.max(0, Math.min(12000, Number(e.target.value) || 0)))}
                className="w-full min-h-[36px] rounded-md border border-ap-frame/40 dark:border-ap-edge-dark bg-white dark:bg-ap-asphalt px-2 py-1 text-xs font-bold text-ap-ink dark:text-ap-chalk"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono tabular-nums">
            <div className="rounded-md ap-card-inset px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                {plainLanguageMode ? 'Adjusted Threshold Pace' : 'Adjusted LT2 Pace'}
              </div>
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {adjPaceLabel}{' '}
                <span className="text-[10px] font-semibold text-ap-muted dark:text-ap-muted-dark">
                  ({adj400Label}/400m)
                </span>
              </div>
            </div>
            <div className="rounded-md ap-card-inset px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark flex items-center gap-1">
                <Gauge className="w-3 h-3 text-ap-cobalt dark:text-ap-volt" />
                <span>Fluid Target</span>
              </div>
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {adjustment.fluidMlPerHr} mL/hr
              </div>
            </div>
            <div className="rounded-md ap-card-inset px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark flex items-center gap-1">
                <Flame className="w-3 h-3 text-ap-clay dark:text-ap-volt" />
                <span>Sodium Target</span>
              </div>
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {adjustment.sodiumMgPerHr} mg/hr
              </div>
            </div>
          </div>

          {adjustment.heatAbortTriggered && (
            <div className="rounded-md ap-status-strained px-2.5 py-1.5 font-sans text-2xs font-semibold leading-snug">
              {adjustment.advisoryNote}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
