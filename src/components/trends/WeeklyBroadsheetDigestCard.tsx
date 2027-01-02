import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ShareNetwork, X } from '../icons/PhosphorIcons';
import type {
  DistanceUnit,
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import {
  buildWeeklyBroadsheetDigest,
  buildWeeklyDigestPlainText,
  type WeeklyBroadsheetDigest,
} from '../../physiology/weeklyBroadsheetEngine';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface WeeklyBroadsheetDigestCardProps {
  activities: UnifiedActivity[];
  wellnessDays?: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  athleteName?: string;
  distanceUnit: DistanceUnit;
  digestOverride?: WeeklyBroadsheetDigest;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

export const WeeklyBroadsheetDigestCard: React.FC<WeeklyBroadsheetDigestCardProps> = ({
  activities,
  wellnessDays = [],
  plannedEvents = [],
  athleteName = 'MeetReady Athlete',
  distanceUnit,
  digestOverride,
  onSelectActivity,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const computedDigest = useMemo(
    () =>
      digestOverride ||
      buildWeeklyBroadsheetDigest({
        activities,
        wellnessDays,
        plannedEvents,
      }),
    [digestOverride, activities, wellnessDays, plannedEvents]
  );
  const digest = computedDigest;

  const maxBarMeters = useMemo(
    () => Math.max(...digest.days.map((d) => d.distanceMeters || 0), 1600),
    [digest.days]
  );

  useEffect(() => {
    if (!modalOpen) return;
    let cancelled = false;
    void (async () => {
      const [{ ensureShareStudioFontsReady }, { renderWeeklyBroadsheetCard }] =
        await Promise.all([
          import('../../utils/shareStudioCanvasEngine'),
          import('../../utils/weeklyBroadsheetCanvas'),
        ]);
      await ensureShareStudioFontsReady();
      if (cancelled || !canvasRef.current) return;
      renderWeeklyBroadsheetCard(canvasRef.current, digest, athleteName, distanceUnit);
    })();
    return () => {
      cancelled = true;
    };
  }, [modalOpen, digest, athleteName, distanceUnit]);

  const handleDownloadPng = async () => {
    if (!canvasRef.current || downloading) return;
    setDownloading(true);
    try {
      const { exportCanvasAsPngBlob, downloadBlob } = await import(
        '../../utils/shareStudioCurator'
      );
      const blob = await exportCanvasAsPngBlob(canvasRef.current);
      if (blob) {
        downloadBlob(blob, `meetready-weekly-${digest.weekStartIso}.png`);
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyText = async () => {
    const text = buildWeeklyDigestPlainText(digest, distanceUnit);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const highlightAct = useMemo(() => {
    if (!digest.highlightSession) return null;
    return activities.find((a) => a.id === digest.highlightSession!.activityId) || null;
  }, [activities, digest.highlightSession]);

  return (
    <section
      data-testid="weekly-broadsheet-card"
      className="border-t border-[#DDD8CC] dark:border-[#2A2F2D] pt-4 pb-2 space-y-3"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-[11px] font-bold tracking-[0.06em] text-[#57544D] dark:text-[#A39E93] uppercase">
            <span className="md:hidden">Weekly Recap · {digest.weekRangeLabel}</span>
            <span className="hidden md:inline">Weekly Broadsheet · {digest.weekRangeLabel}</span>
          </div>
          <p className="text-[12px] text-[#57544D] dark:text-[#A39E93] truncate mt-0.5">
            {digest.editorialVerdict}
          </p>
        </div>
        <button
          type="button"
          data-testid="weekly-broadsheet-open-modal-btn"
          onClick={() => setModalOpen(true)}
          className="min-h-[44px] sm:min-h-[34px] px-3.5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ShareNetwork className="w-3.5 h-3.5" />
          <span>Share Card</span>
        </button>
      </div>

      {/* 3-Column Canonical Hairline KPIs */}
      <div className="grid grid-cols-3 divide-x divide-[#DDD8CC] dark:divide-[#2A2F2D] py-2 border-y border-[#E6E1D6] dark:border-[#252A28] tabular-nums">
        <div className="pr-2.5">
          <div className="font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] uppercase">
            Volume
          </div>
          <div className="font-display font-extrabold text-[24px] sm:text-[26px] leading-none text-[#121413] dark:text-[#F6F3EC] mt-1">
            {formatDistance(digest.totalDistanceMeters, distanceUnit, 1)}
          </div>
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1 truncate">
            {digest.volumeDeltaPct !== null
              ? `${digest.volumeDeltaPct >= 0 ? '+' : ''}${digest.volumeDeltaPct}% vs prev`
              : `${digest.runCount} runs`}
            {digest.excludedCount > 0 ? ` · ${digest.excludedCount} excl` : ''}
          </div>
        </div>
        <div className="px-2.5">
          <div className="font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] uppercase">
            <span className="md:hidden">Fitness</span>
            <span className="hidden md:inline">Fitness (CTL)</span>
          </div>
          <div className="font-display font-extrabold text-[24px] sm:text-[26px] leading-none text-[#1E4D36] dark:text-[#86EFAC] mt-1">
            {digest.ctlEnd.toFixed(1)}
          </div>
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1">
            {digest.ctlDelta >= 0 ? '+' : ''}
            {digest.ctlDelta.toFixed(1)}/wk
          </div>
        </div>
        <div className="pl-2.5">
          <div className="font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] uppercase">
            <span className="md:hidden">Freshness</span>
            <span className="hidden md:inline">Form (TSB)</span>
          </div>
          <div
            className={`font-display font-extrabold text-[24px] sm:text-[26px] leading-none mt-1 ${
              digest.tsbEnd >= 0
                ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                : 'text-[#B83A24] dark:text-[#F07A65]'
            }`}
          >
            {digest.tsbEnd >= 0 ? '+' : ''}
            {digest.tsbEnd.toFixed(1)}
          </div>
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1 truncate">
            {digest.formTag === 'Neutral' ? 'Balanced' : digest.formTag === 'Optimal Build' ? 'Building' : digest.formTag}
          </div>
        </div>
      </div>

      {/* 7-Day M T W R F S S Mini Bar Rhythm */}
      <div className="grid grid-cols-7 gap-1.5 items-end pt-1 pb-0.5">
        {digest.days.map((d) => {
          const hPct =
            d.distanceMeters > 0
              ? Math.max(18, Math.round((d.distanceMeters / maxBarMeters) * 100))
              : 6;
          return (
            <div key={d.iso} className="flex flex-col items-center gap-1">
              <div className="w-full h-9 flex items-end justify-center">
                <div
                  title={`${d.iso}: ${formatDistance(d.distanceMeters, distanceUnit, 1)} · ${Math.round(d.tss)} effort`}
                  style={{ height: `${hPct}%` }}
                  className={`w-full rounded-t-[2.5px] transition-all ${
                    d.distanceMeters <= 0
                      ? 'bg-[#E5E0D4] dark:bg-[#262B28]'
                      : d.isKeyDay
                        ? 'bg-[#B83A24] dark:bg-[#E05A42]'
                        : 'bg-[#1E4D36] dark:bg-[#49B98A]'
                  }`}
                />
              </div>
              <span className="font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93]">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Highlight Session & Next Key Session */}
      {(digest.highlightSession || digest.nextKeySession) && (
        <div className="space-y-1 pt-1 text-[12px] divide-y divide-[#E6E1D6] dark:divide-[#252A28]">
          {digest.highlightSession && (
            <div className="py-1.5 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate">
                  <span className="font-mono text-[11px] font-bold uppercase text-[#B83A24] dark:text-[#F07A65] mr-1.5">
                    {digest.highlightSession.isRace ? 'Race' : 'Highlight'}
                  </span>
                  <strong className="text-[#121413] dark:text-[#F6F3EC]">
                    {digest.highlightSession.name}
                  </strong>
                </div>
                <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5">
                  {formatDistance(digest.highlightSession.distanceMeters, distanceUnit, 1)}
                  {digest.highlightSession.avgPaceSecsPerKm
                    ? ` · ${formatPace(digest.highlightSession.avgPaceSecsPerKm, distanceUnit)}`
                    : ''}
                  <span className="hidden md:inline">{` · ${digest.highlightSession.tss} TSS`}</span>
                </div>
              </div>
              {highlightAct && onSelectActivity && (
                <button
                  type="button"
                  onClick={() => onSelectActivity(highlightAct)}
                  className="min-h-[44px] sm:min-h-[30px] rounded-full px-3 bg-[#EDE9DF] dark:bg-[#1E2220] text-[11px] font-bold text-[#121413] dark:text-[#F6F3EC] cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Open →
                </button>
              )}
            </div>
          )}
          {digest.nextKeySession && (
            <div className="py-1.5 flex items-center justify-between gap-2 truncate">
              <div className="min-w-0 truncate">
                <span className="font-mono text-[11px] font-bold uppercase text-[#1E4D36] dark:text-[#86EFAC] mr-2">
                  Next Key
                </span>
                <strong className="text-[#121413] dark:text-[#F6F3EC]">
                  {digest.nextKeySession.name}
                </strong>
              </div>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] shrink-0 tabular-nums">
                {digest.nextKeySession.dateIso.slice(5)} · {digest.nextKeySession.plannedDurationMins}m
              </span>
            </div>
          )}
        </div>
      )}

      {/* 4:5 Broadsheet Share Modal */}
      {modalOpen && (
        <div
          data-testid="weekly-broadsheet-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Weekly Broadsheet Share Card"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-[440px] rounded-3xl bg-[#F6F3EC] dark:bg-[#161918] border border-[#DDD8CC] dark:border-[#2A2F2D] p-4 sm:p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[11px] font-bold tracking-[0.06em] uppercase text-[#57544D] dark:text-[#A39E93]">
                  4:5 Broadsheet Poster
                </div>
                <div className="text-sm font-bold text-[#121413] dark:text-[#F6F3EC]">
                  {digest.weekRangeLabel}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Weekly Broadsheet modal"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#EDE9DF] dark:bg-[#222624] inline-flex items-center justify-center text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#F6F3EC]">
              <canvas
                ref={canvasRef}
                className="w-full h-auto block"
                aria-label="Weekly Broadsheet preview poster"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="weekly-broadsheet-download-btn"
                disabled={downloading}
                onClick={() => void handleDownloadPng()}
                className="ap-btn-primary !min-h-[42px] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? 'Saving…' : 'Download 4:5 PNG'}</span>
              </button>
              <button
                type="button"
                data-testid="weekly-broadsheet-copy-btn"
                onClick={() => void handleCopyText()}
                className="ap-btn-secondary !min-h-[42px] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#1E4D36]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy Text Digest'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
