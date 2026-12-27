import React, { useMemo, useState } from 'react';
import type { TeamSummaryWithRole } from '../../types';

interface WeeklyPrItem {
  id: string;
  mark: string;
  eventLabel: string;
  athleteName: string;
  provenance: string;
}

/**
 * Trackside Atelier v5.0 — Bottom Joy Ledger: New personal bests & standout marks.
 * Renders up to 4 giant Barlow Condensed marks across a crisp 4-column hairline rule strip.
 */
export const CoachWeeklyPrJoyStrip: React.FC<{
  activeTeam: TeamSummaryWithRole | null;
}> = ({ activeTeam }) => {
  const [copied, setCopied] = useState(false);

  const highlights = useMemo<WeeklyPrItem[]>(() => {
    const members = (activeTeam?.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.seedMarkOrFtp
    );
    const items: WeeklyPrItem[] = [];
    for (const m of members) {
      const raw = (m.seedMarkOrFtp || '').trim();
      if (!raw) continue;
      const parts = raw.split(/\s+/);
      const hasPrefix = parts.length >= 2 && /[a-z]/i.test(parts[0]);
      const eventLabel = hasPrefix ? parts[0] : (m.eventGroup || 'Track').replace(/_/g, ' ');
      const mark = hasPrefix ? parts.slice(1).join(' ') : raw;
      items.push({
        id: m.membershipId,
        mark,
        eventLabel,
        athleteName: m.invitedName,
        provenance: m.squadGroup ? `${m.squadGroup} · Season mark` : 'Official mark',
      });
      if (items.length >= 4) break;
    }
    return items;
  }, [activeTeam?.memberships]);

  if (highlights.length === 0) return null;

  const handleShare = async () => {
    const teamName = activeTeam?.brand?.name || 'MeetReady Team';
    const lines = [
      `${teamName} — Highlight Marks`,
      ...highlights.map((h) => `${h.mark} · ${h.athleteName} (${h.eventLabel})`),
    ];
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines.join('\n'));
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  };

  return (
    <section
      data-testid="coach-weekly-pr-joy-strip"
      aria-label="New personal bests this week"
      className="pt-7 space-y-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
          New personal bests this week
        </h2>
        <button
          type="button"
          onClick={() => void handleShare()}
          className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[32px] px-3 text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] cursor-pointer"
        >
          {copied ? 'Copied highlight sheet ✓' : 'Share highlight sheet →'}
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-b border-[#121413] dark:border-[#F6F3EC] border-b-[#CFC9BC] dark:border-b-[#2C312E]">
        {highlights.map((item, idx) => (
          <div
            key={item.id}
            className={`py-4 ${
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
            <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] mt-2 truncate">
              {item.athleteName}
            </div>
            <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] truncate">
              {item.provenance}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
