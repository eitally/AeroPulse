import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ShareNetwork, ShieldCheck, X } from '../icons/PhosphorIcons';
import type { TeamSummaryWithRole } from '../../types';

interface WeeklyPrItem {
  id: string;
  mark: string;
  eventLabel: string;
  athleteName: string;
  provenance: string;
  photoReleaseOptOut: boolean;
  tier: 1 | 2 | 3 | 4 | 5;
}

/**
 * Trackside Atelier v5.5 — Team Weekly PR Joy Ledger + Branded 9:16 Meet Recap Card Studio.
 * Automatically filters out FERPA `photoReleaseOptOut` athletes from exported graphics.
 */
export const CoachWeeklyPrJoyStrip: React.FC<{
  activeTeam: TeamSummaryWithRole | null;
}> = ({ activeTeam }) => {
  const [copied, setCopied] = useState(false);
  const [showStudio, setShowStudio] = useState(false);
  const [eventTitle, setEventTitle] = useState('Weekly Team PR Highlights');
  const [customCaption, setCustomCaption] = useState('');
  const [resultsUrl, setResultsUrl] = useState('');
  const [downloadNote, setDownloadNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { highlights, shareSafeHighlights, excludedOptOutCount } = useMemo(() => {
    const members = (activeTeam?.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.seedMarkOrFtp
    );
    const items: WeeklyPrItem[] = [];
    let optOutSkipped = 0;
    for (const m of members) {
      const raw = (m.seedMarkOrFtp || '').trim();
      if (!raw) continue;
      const parts = raw.split(/\s+/);
      const hasPrefix = parts.length >= 2 && /[a-z]/i.test(parts[0]);
      const eventLabel = hasPrefix ? parts[0] : (m.eventGroup || 'Track').replace(/_/g, ' ');
      const mark = hasPrefix ? parts.slice(1).join(' ') : raw;
      const isOptOut = Boolean(m.photoReleaseOptOut);
      if (isOptOut) optOutSkipped += 1;
      items.push({
        id: m.membershipId,
        mark,
        eventLabel,
        athleteName: m.invitedName,
        provenance: m.squadGroup ? `${m.squadGroup} · Season mark` : 'Official mark',
        photoReleaseOptOut: isOptOut,
        tier: items.length === 0 ? 4 : items.length === 1 ? 3 : items.length === 2 ? 2 : 1,
      });
    }
    const safe = items.filter((i) => !i.photoReleaseOptOut).slice(0, 4);
    return {
      highlights: items.slice(0, 4),
      shareSafeHighlights: safe,
      excludedOptOutCount: optOutSkipped,
    };
  }, [activeTeam?.memberships]);

  const teamName = activeTeam?.brand?.name || 'MeetReady Team';
  const accentHex = activeTeam?.brand?.primaryHex || '#B83A24';
  const schoolMonogram =
    (activeTeam?.brand?.shortName || teamName)
      .split(/\s+/)
      .map((w) => w[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'MR';

  useEffect(() => {
    if (!showStudio || shareSafeHighlights.length === 0) return;
    let active = true;
    void import('../../utils/shareStudioCanvasEngine').then(
      ({ ensureShareStudioFontsReady, renderTeamHighlightCard }) => {
        void ensureShareStudioFontsReady().then(() => {
          if (!active || !canvasRef.current) return;
          renderTeamHighlightCard(canvasRef.current, {
            teamName,
            schoolMonogram,
            accentHex,
            eventTitle: eventTitle.trim() || 'Weekly Team PR Highlights',
            dateLabel: new Date().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }),
            highlights: shareSafeHighlights.map((h) => ({
              mark: h.mark,
              eventLabel: h.eventLabel,
              athleteName: h.athleteName,
              subline: h.photoReleaseOptOut ? undefined : h.provenance,
              tier: h.tier,
            })),
            customCaption: customCaption.trim() || undefined,
            officialResultsUrl: resultsUrl.trim() || undefined,
            ferpaPhotoSafeCount: excludedOptOutCount,
            includeIgTag: true,
          });
        });
      }
    );
    return () => {
      active = false;
    };
  }, [
    showStudio,
    shareSafeHighlights,
    teamName,
    schoolMonogram,
    accentHex,
    eventTitle,
    customCaption,
    resultsUrl,
    excludedOptOutCount,
  ]);

  if (highlights.length === 0) return null;

  const handleCopyText = async () => {
    const lines = [
      `${teamName} — ${eventTitle || 'Highlight Marks'}`,
      ...shareSafeHighlights.map((h) => `${h.mark} · ${h.athleteName} (${h.eventLabel})`),
      ...(resultsUrl.trim() ? [`Official results: ${resultsUrl.trim()}`] : []),
    ];
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines.join('\n'));
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPng = async () => {
    if (!canvasRef.current) return;
    const { downloadBlob, exportCanvasAsPngBlob } = await import('../../utils/shareStudioCurator');
    const blob = await exportCanvasAsPngBlob(canvasRef.current);
    downloadBlob(
      blob,
      `meetready-team-prs-${teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
    );
    setDownloadNote('9:16 PR card downloaded (FERPA photo-safe).');
  };

  return (
    <section
      data-testid="coach-weekly-pr-joy-strip"
      aria-label="New personal bests this week"
      className="pt-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
            New personal bests this week
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[11px] font-bold">
            <ShieldCheck className="w-3 h-3" />
            <span>FERPA Safe</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="coach-open-pr-share-studio-btn"
            onClick={() => {
              setDownloadNote(null);
              setShowStudio((v) => !v);
            }}
            className="ap-btn-primary rounded-full min-h-[36px] px-4 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShareNetwork className="w-3.5 h-3.5" />
            <span>{showStudio ? 'Hide Card Studio' : 'Share 9:16 PR Card'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="mr-action-quiet rounded-full min-h-[36px] px-3 text-xs font-semibold text-[#524E46] dark:text-[#D4CFC4] cursor-pointer"
          >
            {copied ? 'Copied ✓' : 'Copy text'}
          </button>
        </div>
      </div>

      {/* Broadsheet 4-Column Marks Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-b border-[#121413] dark:border-[#F6F3EC] border-b-[#CFC9BC] dark:border-b-[#2C312E]">
        {highlights.map((item, idx) => (
          <div
            key={item.id}
            className={`py-3.5 ${
              idx % 2 === 0
                ? 'pr-4 border-r border-[#CFC9BC] dark:border-[#2C312E]'
                : 'pl-4 lg:pr-4'
            } ${
              idx < 2 ? 'border-b lg:border-b-0 border-[#CFC9BC] dark:border-[#2C312E]' : ''
            } ${
              idx === 1 ? 'lg:border-r lg:border-[#CFC9BC] dark:lg:border-[#2C312E]' : ''
            } ${idx === 2 ? 'lg:pl-4 lg:border-r lg:border-[#CFC9BC] dark:lg:border-[#2C312E]' : ''} ${
              idx === 3 ? 'lg:pl-4 lg:pr-0' : ''
            } ${idx === 0 ? 'lg:pl-0' : ''}`}
          >
            <div className="font-display font-extrabold text-[34px] sm:text-[40px] leading-[0.95] tabular-nums text-[#121413] dark:text-[#F6F3EC]">
              {item.mark}
            </div>
            <div className="text-[13px] font-bold text-[#1E4D36] dark:text-[#86EFAC] mt-1">
              {item.eventLabel}
            </div>
            <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] mt-1.5 truncate">
              {item.athleteName}
            </div>
            <div className="text-xs text-[#524E46] dark:text-[#A39E93] truncate">
              {item.photoReleaseOptOut ? 'Excluded from public card (FERPA)' : item.provenance}
            </div>
          </div>
        ))}
      </div>

      {/* Expandable Branded 9:16 Team Recap Card Studio */}
      {showStudio && (
        <div
          data-testid="coach-team-pr-share-studio"
          className="rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-[#121413] dark:text-[#F6F3EC]">
                Branded 9:16 Meet Recap &amp; PR Card (1080×1920)
              </div>
              {excludedOptOutCount > 0 && (
                <p className="text-xs text-[#1E4D36] dark:text-[#86EFAC]">
                  {excludedOptOutCount} athlete{excludedOptOutCount === 1 ? '' : 's'} with photo opt-out excluded automatically.
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Close card studio"
              onClick={() => setShowStudio(false)}
              className="min-h-[34px] min-w-[34px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-start gap-4">
            <canvas
              ref={canvasRef}
              className="w-[156px] aspect-[9/16] rounded-lg shadow-md border border-black/15 shrink-0 mx-auto sm:mx-0"
            />
            <div className="flex-1 w-full space-y-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                  Meet / Week Title
                </span>
                <input
                  type="text"
                  data-testid="coach-pr-card-title-input"
                  maxLength={48}
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                  Coach Caption (optional)
                </span>
                <input
                  type="text"
                  data-testid="coach-pr-card-caption-input"
                  maxLength={90}
                  value={customCaption}
                  onChange={(e) => setCustomCaption(e.target.value)}
                  placeholder="Huge day on the oval — proud of every lane!"
                  className="w-full min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                  Official Results Link (adds scannable QR)
                </span>
                <input
                  type="url"
                  data-testid="coach-pr-card-results-url-input"
                  value={resultsUrl}
                  onChange={(e) => setResultsUrl(e.target.value)}
                  placeholder="https://www.athletic.net/..."
                  className="w-full min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC]"
                />
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  data-testid="coach-pr-card-download-btn"
                  onClick={() => void handleDownloadPng()}
                  className="min-h-[40px] px-4 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save 9:16 PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="min-h-[40px] px-4 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
                >
                  {copied ? 'Copied Summary ✓' : 'Copy Text Summary'}
                </button>
              </div>
              {downloadNote && (
                <p className="font-mono text-xs text-[#1E4D36] dark:text-[#86EFAC]">
                  {downloadNote}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
