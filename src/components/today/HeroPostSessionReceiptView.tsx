import React from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Sliders,
  TrendingUp,
} from '../icons/PhosphorIcons';
import {
  formatOneHzHint,
  formatOptimalTunnelLabel,
} from '../../utils/plainLanguage';
import type { SessionImpactReceipt, TrainingProductivitySummary } from '../../physiology/trainingProductivityEngine';
import type { UnifiedActivity } from '../../types';

interface HeroPostSessionReceiptViewProps {
  sessionReceipt: SessionImpactReceipt;
  productivity: TrainingProductivitySummary;
  plainLanguageMode: boolean;
  isWorkbenchExpanded: boolean;
  onToggleWorkbench: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  toneBadgeClass: (tone: TrainingProductivitySummary['verdictTone']) => string;
}

export const HeroPostSessionReceiptView: React.FC<HeroPostSessionReceiptViewProps> = ({
  sessionReceipt,
  productivity,
  plainLanguageMode,
  isWorkbenchExpanded,
  onToggleWorkbench,
  onSelectActivity,
  toneBadgeClass,
}) => {
  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* LEFT 6 COLS: How This Session Moved Your 7-Day Needle */}
      <div className="lg:col-span-6 rounded-xl liquid-glass-subtle p-4 flex flex-col justify-between space-y-3.5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk">
              {sessionReceipt.needleHeadline}
            </h3>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold">
              <span className="px-2 py-0.5 rounded-md bg-[#EDE9DF] dark:bg-ap-turf text-ap-ink dark:text-ap-chalk">
                {sessionReceipt.verdictBeforeLabel}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark" />
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md ${toneBadgeClass(
                  productivity.verdictTone
                )}`}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full bg-current shrink-0"
                  aria-hidden="true"
                />
                <span>{sessionReceipt.verdictAfterLabel}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
            <span>
              7d Load: <strong>{sessionReceipt.acuteLoadBefore}</strong> →{' '}
              <strong className="text-ap-ink dark:text-ap-chalk">
                {sessionReceipt.acuteLoadAfter} TSS
              </strong>
            </span>
            <span className="opacity-40">·</span>
            <span>
              {formatOptimalTunnelLabel(plainLanguageMode)}: {sessionReceipt.optimalLoadMin}–
              {sessionReceipt.optimalLoadMax} TSS
            </span>
          </div>
        </div>

        {/* Session Energy-System Contribution Rows */}
        <div className="space-y-2 pt-2 border-t border-[var(--ap-inset-border)]">
          <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Energy-System Strain Added &amp; 7d Mix Shift
          </div>
          <div className="grid grid-cols-3 divide-x divide-[var(--ap-inset-border)] font-mono tabular-nums">
            {sessionReceipt.bucketShiftHighlights.map((b, idx) => (
              <div
                key={b.key}
                className={`py-1 space-y-1 ${idx === 0 ? 'pr-2.5' : idx === 1 ? 'px-2.5' : 'pl-2.5'}`}
              >
                <div className="flex items-center justify-between gap-1 text-2xs">
                  <span className="font-bold truncate" style={{ color: b.colorHex }}>
                    {b.shortLabel}
                  </span>
                  {b.closedDeficit ? (
                    <span className="inline-flex items-center gap-0.5 text-2xs font-bold text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3 h-3 shrink-0" weight="bold" />
                      <span>Closed</span>
                    </span>
                  ) : b.insideTargetNow ? (
                    <span className="inline-flex items-center text-2xs text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3 h-3 shrink-0" weight="bold" />
                    </span>
                  ) : null}
                </div>
                <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                  +{b.addedPts}{' '}
                  <span className="text-2xs font-normal text-ap-muted dark:text-ap-muted-dark">
                    pts
                  </span>
                </div>
                <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {b.shareBeforePct}% →{' '}
                  <strong className="text-ap-ink dark:text-ap-chalk">{b.shareAfterPct}%</strong>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recovery Window & Tomorrow Preview */}
        <div className="pt-2.5 border-t border-[var(--ap-inset-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-mono font-semibold text-ap-ink dark:text-ap-chalk">
            <Clock className="w-3.5 h-3.5 text-[#0D9488]" />
            <span>Est. Recovery: ~{sessionReceipt.recoveryHours}h</span>
          </div>
          <span className="text-ap-muted dark:text-ap-muted-dark font-medium">
            {sessionReceipt.tomorrowHeadline}
          </span>
        </div>
      </div>

      {/* RIGHT 6 COLS: 30-Second Session Performance Receipt */}
      <div className="lg:col-span-6 rounded-xl liquid-glass-subtle p-4 flex flex-col justify-between space-y-3.5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk truncate">
              {sessionReceipt.combinedTitle}
            </h3>
            <span className="px-2 py-0.5 rounded-md liquid-capsule-track font-mono text-2xs font-bold text-ap-ink dark:text-ap-chalk shrink-0">
              {sessionReceipt.totalDurationMins}m · {sessionReceipt.totalLoad} TSS
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--ap-inset-border)] font-mono tabular-nums pt-1">
            <div className="py-1.5 sm:py-0 sm:pr-3">
              <div className="text-2xs font-sans text-ap-muted dark:text-ap-muted-dark">
                {sessionReceipt.primaryOutputLabel}
              </div>
              <div className="mt-0.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                {sessionReceipt.primaryOutputValue}
              </div>
              <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                {sessionReceipt.secondaryOutputValue}
              </div>
            </div>

            <div className="py-1.5 sm:py-0 sm:px-3">
              <div className="flex items-center justify-between text-2xs font-sans text-ap-muted dark:text-ap-muted-dark">
                <span>Efficiency (EF)</span>
                <TrendingUp className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-0.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                {sessionReceipt.efValue !== null ? sessionReceipt.efValue.toFixed(2) : '—'}
              </div>
              <div
                className={`text-2xs font-semibold ${
                  sessionReceipt.efDeltaPct !== null && sessionReceipt.efDeltaPct >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {sessionReceipt.efDeltaPct !== null
                  ? `${sessionReceipt.efDeltaPct >= 0 ? `+${sessionReceipt.efDeltaPct}%` : `${sessionReceipt.efDeltaPct}%`} vs 28d avg`
                  : 'Sport EF logged'}
              </div>
            </div>

            <div className="py-1.5 sm:py-0 sm:pl-3">
              <div className="text-2xs font-sans text-ap-muted dark:text-ap-muted-dark">
                Aerobic Drift
              </div>
              <div className="mt-0.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                {sessionReceipt.decouplingPct !== null
                  ? `${sessionReceipt.decouplingPct}%`
                  : sessionReceipt.debriefReport?.wPrimeMinPct !== null &&
                      sessionReceipt.debriefReport?.wPrimeMinPct !== undefined
                    ? `${sessionReceipt.debriefReport.wPrimeMinPct}% W' floor`
                    : 'Coupled'}
              </div>
              <div
                className={`text-2xs truncate ${
                  sessionReceipt.decouplingTone === 'prime'
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : sessionReceipt.decouplingTone === 'strained'
                      ? 'text-rose-700 dark:text-rose-400 font-semibold'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {sessionReceipt.decouplingVerdict}
              </div>
            </div>
          </div>
        </div>

        {(sessionReceipt.powerZones7.length > 0 || sessionReceipt.hrZones5.length > 0) && (
          <div className="space-y-1.5 pt-1 border-t border-[var(--ap-inset-border)]">
            {[
              { title: '5-Zone HR Distribution', zones: sessionReceipt.hrZones5 },
              { title: '7-Zone Power Distribution', zones: sessionReceipt.powerZones7 },
            ]
              .filter((dist) => dist.zones.length > 0)
              .map((dist) => (
                <div key={dist.title} className="space-y-1">
                  <div className="flex items-center justify-between text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                    <span>{dist.title}</span>
                    <span>
                      {dist.zones
                        .filter((z) => z.pct >= 6)
                        .map((z) => `${z.zone} ${z.pct}%`)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden flex bg-[#EDE9DF] dark:bg-ap-turf">
                    {dist.zones.map((z) =>
                      z.pct > 0 ? (
                        <div
                          key={z.zone}
                          style={{ width: `${z.pct}%`, backgroundColor: z.colorHex }}
                          title={`${z.zone} (${z.label}): ${z.pct}% (${Math.round(z.secs / 60)}m)`}
                        />
                      ) : null
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            {sessionReceipt.debriefReport
              ? sessionReceipt.debriefReport.headline
              : formatOneHzHint(plainLanguageMode)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={isWorkbenchExpanded}
              onClick={onToggleWorkbench}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Customize &amp; Export</span>
            </button>
            {onSelectActivity && (
              <button
                type="button"
                onClick={() => onSelectActivity(sessionReceipt.primaryActivity)}
                className="ap-btn-pine !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Inspect 1Hz Telemetry →</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
