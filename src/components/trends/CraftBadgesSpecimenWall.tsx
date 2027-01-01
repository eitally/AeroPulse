import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ShareNetwork, X } from '../icons/PhosphorIcons';
import type {
  CraftBadgeCategory,
  CraftBadgeEvaluation,
  DistanceUnit,
  UnifiedActivity,
} from '../../types';
import { CRAFT_BADGE_CATEGORY_LABELS } from '../../physiology/craftBadgesEngine';
import {
  buildCuratedShareSummary,
  buildInstagramShareCaption,
  downloadBlob,
  exportCanvasAsPngBlob,
  MEETREADY_INSTAGRAM_HANDLE,
  shareCanvasForInstagram,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderBadgeUnlockedCard,
} from '../../utils/shareStudioCanvasEngine';
import { CraftBadgeEmblem } from './CraftBadgeEmblem';

export interface CraftBadgesSpecimenWallProps {
  badges: CraftBadgeEvaluation[];
  activities: UnifiedActivity[];
  athleteName: string;
  distanceUnit: DistanceUnit;
}

type FilterMode = 'EARNED' | 'IN_PROGRESS' | 'HIDDEN' | 'ALL';

export const CraftBadgesSpecimenWall: React.FC<CraftBadgesSpecimenWallProps> = ({
  badges,
  activities,
  athleteName,
  distanceUnit,
}) => {
  const [filterMode, setFilterMode] = useState<FilterMode>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CraftBadgeCategory | 'ALL'>('ALL');
  const [sharingBadge, setSharingBadge] = useState<CraftBadgeEvaluation | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const earnedCount = useMemo(() => badges.filter((b) => b.unlocked).length, [badges]);
  const inProgressCount = useMemo(
    () => badges.filter((b) => !b.unlocked && b.revealed && b.progressPct > 0).length,
    [badges]
  );
  const hiddenCount = useMemo(() => badges.filter((b) => b.def.hidden).length, [badges]);

  const filtered = useMemo(() => {
    return badges.filter((b) => {
      if (categoryFilter !== 'ALL' && b.def.category !== categoryFilter) return false;
      if (filterMode === 'EARNED') return b.unlocked;
      if (filterMode === 'IN_PROGRESS') return !b.unlocked && b.revealed && b.progressPct > 0;
      if (filterMode === 'HIDDEN') return Boolean(b.def.hidden);
      return true;
    });
  }, [badges, filterMode, categoryFilter]);

  const shareSummary = useMemo(
    () =>
      buildCuratedShareSummary({
        athleteName,
        allActivities: activities,
        periodActivities: activities,
        periodLabel: String(new Date().getFullYear()),
        periodShortTag: String(new Date().getFullYear()),
        distanceUnit,
      }),
    [athleteName, activities, distanceUnit]
  );

  useEffect(() => {
    if (!sharingBadge) return;
    let active = true;
    void ensureShareStudioFontsReady().then(() => {
      if (active && canvasRef.current) {
        renderBadgeUnlockedCard(canvasRef.current, sharingBadge, shareSummary, {
          includeIgTag: true,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [sharingBadge, shareSummary]);

  const handleDownloadBadgePng = async () => {
    if (!canvasRef.current || !sharingBadge) return;
    const blob = await exportCanvasAsPngBlob(canvasRef.current);
    downloadBlob(blob, `meetready-badge-${sharingBadge.def.id}.png`);
    setShareNote('9:16 badge card saved.');
  };

  const handleShareBadgeIg = async () => {
    if (!canvasRef.current || !sharingBadge) return;
    const res = await shareCanvasForInstagram(canvasRef.current, {
      filename: `meetready-badge-${sharingBadge.def.id}.png`,
      caption: `Unlocked "${sharingBadge.def.name}" — ${buildInstagramShareCaption(shareSummary)}`,
      title: `${sharingBadge.def.name} · MeetReady`,
      preferWebShare: true,
    });
    if (res.method === 'DOWNLOADED') {
      setShareNote(`Saved & copied ${MEETREADY_INSTAGRAM_HANDLE} caption.`);
    }
  };

  return (
    <div data-testid="craft-badges-wall" className="space-y-4">
      {/* Quiet Inline Filter Links */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#CFC9BC] dark:border-[#2C312E]">
        <div role="group" aria-label="Badge filter" className="flex flex-wrap items-center gap-3 text-xs">
          {(
            [
              { id: 'EARNED', label: `Earned ${earnedCount}` },
              { id: 'IN_PROGRESS', label: `In progress ${inProgressCount}` },
              { id: 'HIDDEN', label: `Hidden ${hiddenCount}` },
              { id: 'ALL', label: `All ${badges.length}` },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((f) => {
            const active = filterMode === f.id;
            return (
              <button
                key={f.id}
                type="button"
                data-testid={`badges-filter-${f.id.toLowerCase()}`}
                aria-pressed={active}
                onClick={() => setFilterMode(f.id)}
                className={`min-h-[36px] pb-1 font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC] dark:border-[#D8FF2A]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Badge category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as CraftBadgeCategory | 'ALL')}
          className="min-h-[36px] px-2.5 rounded-md bg-transparent border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
        >
          <option value="ALL">All categories</option>
          {(Object.keys(CRAFT_BADGE_CATEGORY_LABELS) as CraftBadgeCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {CRAFT_BADGE_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
      </div>

      {/* Inline 9:16 Badge Share Preview */}
      {sharingBadge && (
        <div
          data-testid="badge-share-preview"
          className="p-4 rounded-xl bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex flex-col sm:flex-row items-center gap-4"
        >
          <canvas
            ref={canvasRef}
            className="w-[140px] aspect-[9/16] rounded shadow-md border border-black/15 shrink-0"
          />
          <div className="flex-1 space-y-2 text-center sm:text-left">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-extrabold">{sharingBadge.def.name}</strong>
              <button
                type="button"
                aria-label="Close badge share preview"
                onClick={() => {
                  setSharingBadge(null);
                  setShareNote(null);
                }}
                className="min-h-[34px] min-w-[34px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
              {sharingBadge.def.criteriaShort} · 1080×1920 Share Studio Card
            </p>
            <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleDownloadBadgePng()}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareBadgeIg()}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#B83A24] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
                <span>Share to IG</span>
              </button>
            </div>
            {shareNote && (
              <p className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A]">{shareNote}</p>
            )}
          </div>
        </div>
      )}

      {/* Open Hairline Specimen Grid */}
      <div className="grid grid-cols-2 border-t border-l border-[#CFC9BC] dark:border-[#2C312E]">
        {filtered.map((b) => (
          <div
            key={b.def.id}
            data-testid={`craft-badge-${b.def.id}`}
            className="p-4 border-r border-b border-[#CFC9BC] dark:border-[#2C312E] flex flex-col items-center text-center gap-2"
          >
            <CraftBadgeEmblem
              kind={b.def.emblemKind}
              accentHex={b.def.accentHex}
              unlocked={b.unlocked}
              hiddenLocked={!b.revealed}
              size={58}
            />
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold leading-tight">
                {b.revealed ? b.def.name : 'Hidden Badge'}
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] leading-snug">
                {b.revealed ? b.def.criteriaShort : 'Keep training to reveal'}
              </div>
            </div>

            {b.unlocked ? (
              <button
                type="button"
                data-testid={`badge-share-btn-${b.def.id}`}
                onClick={() => {
                  setShareNote(null);
                  setSharingBadge(b);
                }}
                className="mt-1 min-h-[30px] px-2.5 rounded-full border border-[#1E4D36] text-[#1E4D36] dark:border-[#86EFAC] dark:text-[#86EFAC] font-mono text-[10px] font-bold cursor-pointer hover:bg-[#1E4D36]/10"
              >
                Share Card
              </button>
            ) : (
              <div className="w-full max-w-[110px] space-y-1 pt-1">
                <div className="h-[2px] w-full bg-[#E2DDD1] dark:bg-[#2C312E] overflow-hidden">
                  <div
                    className="h-full bg-[#B83A24]"
                    style={{ width: `${b.revealed ? b.progressPct : 0}%` }}
                  />
                </div>
                <div className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                  {b.progressLabel}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
