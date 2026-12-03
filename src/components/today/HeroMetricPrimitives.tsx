import React from 'react';
import { Check } from '../icons/PhosphorIcons';
import { formatSystemBucketLabel } from '../../utils/plainLanguage';
import type { LoadFocusBucketSummary } from '../../physiology/trainingProductivityEngine';

export const LoadFocusGaugeRow: React.FC<{
  bucket: LoadFocusBucketSummary;
  plainLanguageMode?: boolean;
}> = ({ bucket, plainLanguageMode = false }) => {
  const clampedPct = Math.min(100, Math.max(0, bucket.sharePct));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-2xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: bucket.colorHex }}
          />
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
            {formatSystemBucketLabel(bucket.key, plainLanguageMode)}
          </span>
          {!plainLanguageMode && (
            <span className="text-2xs font-mono text-slate-600 dark:text-slate-400 hidden sm:inline">
              {bucket.zoneSubtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
          <span className="font-bold text-slate-900 dark:text-white">
            {bucket.loadPts}
          </span>
          <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            ({bucket.sharePct}%)
          </span>
          {bucket.status === 'OPTIMAL' ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <Check className="w-3 h-3 shrink-0" weight="bold" />
              <span>Target</span>
            </span>
          ) : bucket.status === 'SHORTFALL' ? (
            <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
              {bucket.deltaPtsToTarget} pts
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-orange-500/15 text-orange-700 dark:text-orange-300">
              +{bucket.deltaPtsToTarget} pts
            </span>
          )}
        </div>
      </div>

      <div className="relative h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800/90 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(clampedPct > 0 ? 3 : 0, clampedPct)}%`,
            backgroundColor: bucket.colorHex,
          }}
        />
        <div
          className="absolute top-0 bottom-0 border-x-2 border-dashed border-slate-700/70 dark:border-white/75 bg-slate-900/[0.06] dark:bg-white/[0.09] pointer-events-none"
          style={{
            left: `${bucket.targetMinPct}%`,
            width: `${Math.max(4, bucket.targetMaxPct - bucket.targetMinPct)}%`,
          }}
          title={`Optimal Target Zone: ${bucket.targetMinPct}%–${bucket.targetMaxPct}% (${bucket.targetMinPts}–${bucket.targetMaxPts} pts)`}
        />
      </div>
    </div>
  );
};

export const ReadinessMetricCell: React.FC<{
  label: React.ReactNode;
  subLabel: React.ReactNode;
  value: React.ReactNode;
  bullet?: React.ReactNode;
  className?: string;
  truncateValue?: boolean;
}> = ({ label, subLabel, value, bullet, className = '', truncateValue = false }) => (
  <div
    className={`p-2 lg:p-0 lg:py-2 rounded-lg lg:rounded-none bg-slate-100/50 dark:bg-white/5 lg:bg-transparent lg:dark:bg-transparent ${className}`}
  >
    <div className="flex items-center justify-between text-2xs font-sans text-ap-muted dark:text-ap-muted-dark">
      {label}
      <span className="text-2xs opacity-85">{subLabel}</span>
    </div>
    <div
      className={`mt-0.5 ${
        bullet ? 'flex items-center justify-between gap-2 ' : ''
      }text-xs sm:text-sm font-bold text-ap-ink dark:text-white${truncateValue ? ' truncate' : ''}`}
    >
      <span>{value}</span>
      {bullet}
    </div>
  </div>
);
