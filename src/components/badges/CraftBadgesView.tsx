import React, { Suspense, useMemo, useState } from 'react';
import { MagnifyingGlass, X } from '../icons/PhosphorIcons';
import type {
  AthleteGearItem,
  AthleteProfile,
  CraftBadgeCategory,
  CraftBadgeEvaluation,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  UnifiedActivity,
} from '../../types';
import {
  CRAFT_BADGE_CATEGORY_LABELS,
  CRAFT_BADGE_TIER_LABELS,
  evaluateAllCraftBadges,
} from '../../physiology/craftBadgesEngine';
import {
  readPinnedQuestBadgeIds,
  readSignatureBadgeIds,
  togglePinnedQuestBadgeId,
  toggleSignatureBadgeId,
  type BadgeUnlockCelebrationItem,
} from '../../utils/badgeShowcaseStorage';
import { readRecipeGamificationState } from '../../utils/workoutRecipeCatalog';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';
import { BadgeDetailDossier } from './BadgeDetailDossier';

const BadgeUnlockFireworksOverlay = lazyWithRetry(
  () =>
    import('./BadgeUnlockFireworksOverlay').then((m) => ({
      default: m.BadgeUnlockFireworksOverlay,
    })),
  { chunkKey: 'BadgeUnlockFireworksOverlay', restoreTab: 'badges' }
);

export interface CraftBadgesViewProps {
  activities: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  gearItems?: AthleteGearItem[];
  sessionCheckIns?: SessionCheckInRecord[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  onSelectActivity: (act: UnifiedActivity) => void;
  onCelebrateInPod?: (badge: CraftBadgeEvaluation) => void;
}

type FilterMode = 'ALL' | 'EARNED' | 'UPGRADEABLE' | 'IN_PROGRESS' | 'HIDDEN' | 'LOCKED';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatTinyDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const m = Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1));
  return `${MONTH_SHORT[m]} ${Number(iso.slice(8, 10))}`;
}

export const CraftBadgesView: React.FC<CraftBadgesViewProps> = ({
  activities,
  plannedEvents,
  gearItems,
  sessionCheckIns,
  athleteProfile,
  distanceUnit,
  onSelectActivity,
  onCelebrateInPod,
}) => {
  const isCompactViewport = useIsMobileViewport(1024);
  const [filterMode, setFilterMode] = useState<FilterMode>('EARNED');
  const [categoryFilter, setCategoryFilter] = useState<CraftBadgeCategory | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(null);
  const [desktopDossierOpen, setDesktopDossierOpen] = useState(true);
  const [mobileDossierOpen, setMobileDossierOpen] = useState(false);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);
  const [signatureIds, setSignatureIds] = useState<string[]>(() => readSignatureBadgeIds());
  const [questIds, setQuestIds] = useState<string[]>(() => readPinnedQuestBadgeIds());
  const [celebrationItems, setCelebrationItems] = useState<BadgeUnlockCelebrationItem[] | null>(null);

  const badges = useMemo(
    () =>
      evaluateAllCraftBadges({
        activities,
        plannedEvents,
        gearItems,
        sessionCheckIns,
        athleteProfile,
        distanceUnit,
        recipeGamification: readRecipeGamificationState(),
      }),
    [activities, plannedEvents, gearItems, sessionCheckIns, athleteProfile, distanceUnit]
  );

  const earnedBadges = useMemo(() => badges.filter((b) => b.unlocked), [badges]);
  const hiddenTotal = useMemo(() => badges.filter((b) => b.def.hidden).length, [badges]);
  const inProgressBadges = useMemo(
    () => badges.filter((b) => !b.unlocked && b.revealed && b.progressPct > 0),
    [badges]
  );
  const upgradeableBadges = useMemo(
    () =>
      badges
        .filter((b) => b.unlocked && (b.tier || 1) < 5)
        .sort((a, b) => (b.nextTierProgressPct || 0) - (a.nextTierProgressPct || 0)),
    [badges]
  );
  const signatureBadges = useMemo(() => {
    const picked = signatureIds
      .map((id) => badges.find((b) => b.def.id === id && b.unlocked))
      .filter((x): x is CraftBadgeEvaluation => Boolean(x));
    if (picked.length > 0) return picked;
    return [...earnedBadges]
      .sort((a, b) => {
        const aPr = a.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
        const bPr = b.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
        if (aPr !== bPr) return bPr - aPr;
        return (b.tier || 1) - (a.tier || 1);
      })
      .slice(0, 4);
  }, [signatureIds, badges, earnedBadges]);

  const handleToggleSignature = (id: string) => {
    setSignatureIds(toggleSignatureBadgeId(id));
  };
  const handleToggleQuest = (id: string) => {
    setQuestIds(togglePinnedQuestBadgeId(id));
  };
  const handleReplayCelebration = (badge: CraftBadgeEvaluation) => {
    const curTier = badge.tier || 1;
    setCelebrationItems([
      {
        badge,
        kind: curTier >= 2 ? 'TIER_UP' : 'NEW_BADGE',
        previousTier: curTier >= 2 ? ((curTier - 1) as 1 | 2 | 3 | 4) : 0,
        newTier: curTier,
      },
    ]);
  };

  const categoryCounts = useMemo(() => {
    const categories = Object.keys(CRAFT_BADGE_CATEGORY_LABELS) as CraftBadgeCategory[];
    return categories.map((cat) => {
      const subset = badges.filter((b) => b.def.category === cat);
      const earned = subset.filter((b) => b.unlocked).length;
      return { cat, label: CRAFT_BADGE_CATEGORY_LABELS[cat], earned, total: subset.length };
    });
  }, [badges]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return badges.filter((b) => {
      if (categoryFilter !== 'ALL' && b.def.category !== categoryFilter) return false;
      if (filterMode === 'EARNED' && !b.unlocked) return false;
      if (filterMode === 'UPGRADEABLE' && !(b.unlocked && (b.tier || 1) < 5)) return false;
      if (filterMode === 'IN_PROGRESS' && !(!b.unlocked && b.revealed && b.progressPct > 0)) return false;
      if (filterMode === 'HIDDEN' && !b.def.hidden) return false;
      if (filterMode === 'LOCKED' && b.unlocked) return false;
      if (q) {
        if (!b.revealed) return 'hidden badge'.includes(q);
        const hay = [
          b.def.name,
          b.def.criteriaShort,
          CRAFT_BADGE_CATEGORY_LABELS[b.def.category],
          b.evidenceSummary,
          b.unlockingActivity?.name || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [badges, filterMode, categoryFilter, query]);

  const groupedByCategory = useMemo(() => {
    const categories = Object.keys(CRAFT_BADGE_CATEGORY_LABELS) as CraftBadgeCategory[];
    return categories
      .map((cat) => {
        const items = filtered.filter((b) => b.def.category === cat);
        const allInCat = badges.filter((b) => b.def.category === cat);
        const earnedInCat = allInCat.filter((b) => b.unlocked).length;
        return {
          cat,
          label: CRAFT_BADGE_CATEGORY_LABELS[cat],
          items,
          earnedInCat,
          totalInCat: allInCat.length,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [filtered, badges]);

  const activeBadge: CraftBadgeEvaluation | null = useMemo(() => {
    if (selectedBadgeId) {
      const hit = badges.find((b) => b.def.id === selectedBadgeId);
      if (hit) return hit;
    }
    return filtered[0] || earnedBadges[0] || badges[0] || null;
  }, [selectedBadgeId, badges, filtered, earnedBadges]);

  const handleSelectCard = (id: string) => {
    setSelectedBadgeId(id);
    if (isCompactViewport) {
      setMobileDossierOpen(true);
    } else {
      setDesktopDossierOpen(true);
    }
  };

  const statusTabs: Array<{ id: FilterMode; label: string; mobileLabel: string; count: number }> = [
    { id: 'EARNED', label: 'Earned', mobileLabel: 'Earned', count: earnedBadges.length },
    { id: 'UPGRADEABLE', label: 'Upgradeable', mobileLabel: 'Upgrade', count: upgradeableBadges.length },
    { id: 'IN_PROGRESS', label: 'In progress', mobileLabel: 'In progress', count: inProgressBadges.length },
    { id: 'HIDDEN', label: 'Hidden', mobileLabel: 'Hidden', count: hiddenTotal },
    { id: 'LOCKED', label: 'Locked', mobileLabel: 'Locked', count: badges.length - earnedBadges.length },
    { id: 'ALL', label: 'All', mobileLabel: 'All', count: badges.length },
  ];

  const athleteName = athleteProfile?.name || 'Athlete';
  const showDesktopDossier = !isCompactViewport && desktopDossierOpen && Boolean(activeBadge);

  const renderBadgeCard = (b: CraftBadgeEvaluation) => {
    const isSelected = activeBadge?.def.id === b.def.id && (isCompactViewport ? mobileDossierOpen : desktopDossierOpen);
    const bTier = b.tier || 1;
    return (
      <button
        key={b.def.id}
        type="button"
        data-testid={`craft-badge-${b.def.id}`}
        aria-pressed={isSelected}
        onClick={() => handleSelectCard(b.def.id)}
        className={`p-2.5 rounded-lg border text-left flex items-start gap-2.5 transition-colors cursor-pointer min-w-0 ${
          isSelected
            ? 'border-[#1E4D36] dark:border-[#D8FF2A] bg-[#EDE9DF] dark:bg-[#202422]'
            : b.unlocked
              ? 'border-[#CFC9BC] dark:border-[#2C312E] bg-[#F6F3EC] dark:bg-[#171A18] hover:border-[#121413]/40 dark:hover:border-[#F6F3EC]/40'
              : 'border-[#E2DDD1] dark:border-[#262A28] bg-[#F6F3EC]/60 dark:bg-[#151816] hover:border-[#CFC9BC] dark:hover:border-[#3A403C]'
        }`}
      >
        <CraftBadgeEmblem
          kind={b.def.emblemKind}
          accentHex={b.def.accentHex}
          unlocked={b.unlocked}
          hiddenLocked={!b.revealed}
          tier={b.tier}
          earnedCurrentYear={b.earnedCurrentYear}
          showTierPip={b.unlocked && bTier >= 2}
          size={46}
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-[13.5px] font-extrabold leading-tight text-[#121413] dark:text-[#F6F3EC] truncate">
              {b.revealed ? b.def.name : 'Hidden Badge'}
            </span>
            <span
              className={`font-mono text-[11px] shrink-0 tabular-nums whitespace-nowrap ${
                b.unlocked
                  ? 'font-bold text-[#1E4D36] dark:text-[#86EFAC]'
                  : 'text-[#57544D] dark:text-[#A39E93]'
              }`}
            >
              {b.unlocked
                ? bTier >= 2
                  ? `${b.repeatCount && b.repeatCount > 1 ? `×${b.repeatCount} · ` : ''}${CRAFT_BADGE_TIER_LABELS[bTier]}`
                  : b.repeatCount && b.repeatCount > 1
                    ? `×${b.repeatCount}`
                    : ''
                : b.revealed
                  ? `${b.progressPct}%`
                  : '?'}
            </span>
          </div>
          <div className="text-xs leading-snug text-[#57544D] dark:text-[#A39E93] truncate">
            {b.revealed
              ? b.def.criteriaShort.replace(/drift/gi, 'variation')
              : 'Keep training to reveal'}
          </div>

          {b.unlocked ? (
            <div className="space-y-1 pt-0.5 min-w-0">
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] truncate tabular-nums">
                  {b.evidenceSummary || (b.unlockedAtIso ? `Earned ${formatTinyDate(b.unlockedAtIso)}` : 'Verified')}
                </span>
                {b.earnedCurrentYear && b.currentYearLabel && (
                  <span className="shrink-0 px-1.5 py-0 rounded bg-[#D8FF2A] text-[#121413] font-mono text-[11px] font-extrabold leading-tight">
                    ’{b.currentYearLabel.slice(2)}
                  </span>
                )}
              </div>
              {bTier < 5 && (
                <div className="h-[2.5px] w-full bg-[#E2DDD1] dark:bg-[#2C312E] overflow-hidden">
                  <div
                    className="h-full bg-[#1E4D36] dark:bg-[#D8FF2A]"
                    style={{ width: `${Math.max(4, b.nextTierProgressPct || 0)}%` }}
                  />
                </div>
              )}
            </div>
          ) : b.revealed ? (
            <div className="flex items-center gap-2 pt-1">
              <div className="h-[2px] flex-1 bg-[#E2DDD1] dark:bg-[#2C312E] overflow-hidden">
                <div className="h-full bg-[#B83A24]" style={{ width: `${b.progressPct}%` }} />
              </div>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums shrink-0">
                {b.progressLabel}
              </span>
            </div>
          ) : null}
        </div>
      </button>
    );
  };

  const renderTrophyCase = (compactDesktop: boolean) => {
    if (signatureBadges.length === 0) return null;
    return (
      <div
        data-testid="signature-trophy-case"
        className={`rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] ${
          compactDesktop ? 'px-3 py-2 space-y-1.5' : 'p-3 space-y-2'
        }`}
      >
        <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.07em] text-[#57544D] dark:text-[#A39E93]">
            Signature Trophy Case · {signatureBadges.length}/4
          </span>
          <span className="hidden sm:inline font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
            Shown on Profile &amp; Pod
          </span>
        </div>
        <div className={`grid gap-2 ${compactDesktop ? 'grid-cols-4' : 'grid-cols-2'}`}>
          {signatureBadges.map((b) => {
            const bTier = b.tier || 1;
            return (
              <button
                key={`sig-${b.def.id}`}
                type="button"
                onClick={() => handleSelectCard(b.def.id)}
                className="flex items-center gap-2 p-1.5 rounded-lg border border-[#E2DDD1] dark:border-[#2A2F2D] bg-[#F6F3EC] dark:bg-[#131614] hover:border-[#1E4D36] dark:hover:border-[#D8FF2A] text-left cursor-pointer min-w-0 transition-colors"
              >
                <CraftBadgeEmblem
                  kind={b.def.emblemKind}
                  accentHex={b.def.accentHex}
                  unlocked
                  tier={b.tier}
                  earnedCurrentYear={b.earnedCurrentYear}
                  showTierPip={bTier >= 2}
                  size={compactDesktop ? 36 : 38}
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#121413] dark:text-[#F6F3EC] truncate">
                    {b.def.name}
                  </div>
                  <div className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A] truncate tabular-nums">
                    {bTier >= 2 ? (
                      compactDesktop ? `Level ${bTier} · ${CRAFT_BADGE_TIER_LABELS[bTier]}` : CRAFT_BADGE_TIER_LABELS[bTier]
                    ) : (
                      b.metricHighlight || b.evidenceSummary
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderGalleryContent = (desktopGridCols: string) => (
    <div data-testid="craft-badges-wall" className="space-y-5">
      {groupedByCategory.map((group) => (
        <div
          key={group.cat}
          data-testid={`badge-category-group-${group.cat.toLowerCase()}`}
          className="space-y-2"
        >
          <div className="flex items-baseline justify-between gap-2 pb-1 border-b border-[#CFC9BC] dark:border-[#2C312E]">
            <h2 className="font-sans text-xs font-extrabold uppercase tracking-[0.06em] text-[#121413] dark:text-[#F6F3EC]">
              {group.label}
            </h2>
            <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              {group.earnedInCat} / {group.totalInCat} earned
            </span>
          </div>
          <div className={`grid gap-2.5 ${desktopGridCols}`}>
            {group.items.map(renderBadgeCard)}
          </div>
        </div>
      ))}

      {filtered.length === 0 && (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-[#57544D] dark:text-[#A39E93]">
            {filterMode === 'EARNED'
              ? 'No earned badges yet — log your first session to start filling your case.'
              : 'No badges match this filter.'}
          </p>
          {filterMode === 'EARNED' && (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setFilterMode('IN_PROGRESS')}
                className="min-h-[38px] px-3.5 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold cursor-pointer"
              >
                View In Progress
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer"
              >
                Browse All {badges.length}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <section
      data-testid="craft-badges-view"
      aria-label="Craft Badges"
      className="px-3 sm:px-0 pt-2 sm:pt-0 pb-20 lg:pb-8"
    >
      {!isCompactViewport ? (
        /* Desktop 3-Zone Museum Archive Layout: Slim Vertical Index Rail + Gallery + Top-Anchored Full-Height Dossier */
        <div
          className={`grid gap-5 items-start ${
            showDesktopDossier
              ? 'grid-cols-[216px_minmax(0,1fr)_372px]'
              : 'grid-cols-[216px_minmax(0,1fr)]'
          }`}
        >
          {/* Zone 1: Left Vertical Museum Index Rail (ZERO horizontal scrollbars!) */}
          <aside className="sticky top-[68px] max-h-[calc(100vh-84px)] overflow-y-auto pr-3.5 border-r border-[#DDD8CC] dark:border-[#2A2F2D] space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h1 className="font-sans font-extrabold tracking-[-0.025em] text-xl leading-none text-[#121413] dark:text-[#F6F3EC]">
                Badges
              </h1>
              <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
                <strong className="text-[#1E4D36] dark:text-[#D8FF2A]">{earnedBadges.length}</strong> / {badges.length}
              </span>
            </div>

            <label className="relative flex items-center w-full">
              <MagnifyingGlass className="w-3.5 h-3.5 text-[#57544D] dark:text-[#A39E93] absolute left-2.5 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search badges..."
                aria-label="Search badges"
                data-testid="badges-search-input"
                className="w-full min-h-[36px] pl-8 pr-7 rounded-lg bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC] placeholder:text-[#78736A]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute right-1 min-h-[28px] min-w-[28px] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </label>

            <div role="group" aria-label="Badge status filter" className="space-y-0.5">
              {statusTabs.map((f) => {
                const active = filterMode === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`badges-filter-${f.id.toLowerCase()}`}
                    aria-pressed={active}
                    onClick={() => setFilterMode(f.id)}
                    className={`w-full min-h-[32px] px-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                        : 'text-[#3A3832] dark:text-[#D5D0C5] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                    }`}
                  >
                    <span>{f.label}{' '}</span>
                    <span className={`font-mono text-[11px] ${active ? 'opacity-85' : 'text-[#57544D] dark:text-[#A39E93]'}`}>
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-[#DDD8CC] dark:border-[#2A2F2D] space-y-1">
              <div className="px-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93]">
                Categories
              </div>
              <div role="group" aria-label="Filter by badge category" className="space-y-0.5">
                <button
                  type="button"
                  aria-pressed={categoryFilter === 'ALL'}
                  onClick={() => setCategoryFilter('ALL')}
                  className={`w-full min-h-[30px] px-2 rounded-md flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === 'ALL'
                      ? 'bg-[#EDE9DF] dark:bg-[#222624] text-[#121413] dark:text-[#F6F3EC] border border-[#B83A24]/60 dark:border-[#D8FF2A]/60'
                      : 'text-[#3A3832] dark:text-[#CFC9BC] hover:bg-[#EDE9DF]/70 dark:hover:bg-[#1C201E] border border-transparent'
                  }`}
                >
                  <span className="truncate">All Craft</span>
                  <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                    {earnedBadges.length}/{badges.length}
                  </span>
                </button>
                {categoryCounts.map((c) => {
                  const active = categoryFilter === c.cat;
                  const pct = Math.round((c.earned / Math.max(1, c.total)) * 100);
                  return (
                    <button
                      key={c.cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategoryFilter(active ? 'ALL' : c.cat)}
                      className={`w-full px-2 py-1.5 rounded-md text-left transition-colors cursor-pointer space-y-1 ${
                        active
                          ? 'bg-[#EDE9DF] dark:bg-[#222624] text-[#121413] dark:text-[#F6F3EC] border border-[#B83A24]/60 dark:border-[#D8FF2A]/60'
                          : 'text-[#3A3832] dark:text-[#CFC9BC] hover:bg-[#EDE9DF]/70 dark:hover:bg-[#1C201E] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[11.5px]">
                        <span className="font-semibold truncate">{c.label}</span>
                        <span className="font-mono text-[10.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums shrink-0">
                          {c.earned}/{c.total}
                        </span>
                      </div>
                      <div className="h-[2px] w-full bg-[#DDD8CC] dark:bg-[#2A2F2D] overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: active ? '#B83A24' : '#1E4D36',
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Zone 2: Center Trophy Case + Compact Horizontal Badge Gallery (starts right at y=0!) */}
          <div className="min-w-0 space-y-4">
            {renderTrophyCase(true)}
            {renderGalleryContent(showDesktopDossier ? 'grid-cols-2' : 'grid-cols-3')}
          </div>

          {/* Zone 3: Top-Anchored Full-Height Sticky Dossier */}
          {showDesktopDossier && activeBadge && (
            <div className="sticky top-[68px] max-h-[calc(100vh-84px)] overflow-y-auto">
              <BadgeDetailDossier
                badge={activeBadge}
                activities={activities}
                athleteName={athleteName}
                distanceUnit={distanceUnit}
                onSelectActivity={onSelectActivity}
                onCelebrateInPod={onCelebrateInPod}
                onClose={() => setDesktopDossierOpen(false)}
                isSignaturePinned={signatureIds.includes(activeBadge.def.id)}
                isQuestPinned={questIds.includes(activeBadge.def.id)}
                onToggleSignature={handleToggleSignature}
                onToggleQuest={handleToggleQuest}
                onReplayCelebration={handleReplayCelebration}
              />
            </div>
          )}
        </div>
      ) : (
        /* Compact / Mobile Viewport (<1024px) — ZERO horizontal scrollbars! */
        <div className="space-y-3.5">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#DDD8CC] dark:border-[#2A2F2D]">
            <h1 className="font-sans font-extrabold tracking-[-0.025em] text-2xl leading-none text-[#121413] dark:text-[#F6F3EC]">
              Badges
            </h1>
            <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
              <strong className="text-[#1E4D36] dark:text-[#D8FF2A]">{earnedBadges.length}</strong> / {badges.length} earned
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="relative flex items-center flex-1 min-w-0">
              <MagnifyingGlass className="w-4 h-4 text-[#57544D] dark:text-[#A39E93] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search badges..."
                aria-label="Search badges"
                data-testid="badges-search-input"
                className="w-full min-h-[42px] pl-9 pr-8 rounded-full bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC] placeholder:text-[#78736A]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute right-1.5 min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </label>
            <button
              type="button"
              aria-expanded={mobileCatsOpen}
              onClick={() => setMobileCatsOpen((v) => !v)}
              className={`shrink-0 min-h-[42px] px-3.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
                categoryFilter !== 'ALL' || mobileCatsOpen
                  ? 'border-[#121413] bg-[#121413] text-[#F6F3EC] dark:border-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
              }`}
            >
              {categoryFilter === 'ALL' ? 'Categories' : CRAFT_BADGE_CATEGORY_LABELS[categoryFilter]}
            </button>
          </div>

          {mobileCatsOpen && (
            <div
              role="group"
              aria-label="Filter by badge category"
              className="grid grid-cols-2 gap-1.5 p-2.5 rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18]"
            >
              <button
                type="button"
                aria-pressed={categoryFilter === 'ALL'}
                onClick={() => {
                  setCategoryFilter('ALL');
                  setMobileCatsOpen(false);
                }}
                className={`min-h-[38px] px-2.5 rounded-lg border text-left flex items-center justify-between text-xs font-bold ${
                  categoryFilter === 'ALL'
                    ? 'bg-[#121413] border-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:border-[#F6F3EC] dark:text-[#121413]'
                    : 'bg-[#F6F3EC] dark:bg-[#131614] border-[#E2DDD1] dark:border-[#2A2F2D]'
                }`}
              >
                <span>All Craft</span>
                <span className="font-mono text-[11px] opacity-80">{earnedBadges.length}/{badges.length}</span>
              </button>
              {categoryCounts.map((c) => {
                const active = categoryFilter === c.cat;
                return (
                  <button
                    key={c.cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setCategoryFilter(active ? 'ALL' : c.cat);
                      setMobileCatsOpen(false);
                    }}
                    className={`min-h-[38px] px-2.5 rounded-lg border text-left flex items-center justify-between gap-1 text-xs font-semibold ${
                      active
                        ? 'bg-[#121413] border-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:border-[#F6F3EC] dark:text-[#121413]'
                        : 'bg-[#F6F3EC] dark:bg-[#131614] border-[#E2DDD1] dark:border-[#2A2F2D]'
                    }`}
                  >
                    <span className="truncate">{c.label}</span>
                    <span className="font-mono text-[11px] opacity-80 shrink-0">{c.earned}/{c.total}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Wrapping status pills — ZERO horizontal scrollbar! */}
          <div role="group" aria-label="Badge status filter" className="flex flex-wrap gap-1.5">
            {statusTabs.map((f) => {
              const active = filterMode === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`badges-filter-${f.id.toLowerCase()}`}
                  aria-pressed={active}
                  onClick={() => setFilterMode(f.id)}
                  className={`min-h-[34px] px-3 rounded-full border text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'border-[#121413] bg-[#121413] text-[#F6F3EC] dark:border-[#D8FF2A] dark:bg-[#D8FF2A] dark:text-[#121413]'
                      : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#3A3832] dark:text-[#D5D0C5]'
                  }`}
                >
                  <span>{f.mobileLabel}{' '}</span>
                  <span className="font-mono text-[11px] opacity-85">{f.count}</span>
                </button>
              );
            })}
          </div>

          {renderTrophyCase(false)}
          {renderGalleryContent('grid-cols-1 sm:grid-cols-2')}
        </div>
      )}

      {/* Mobile Top-Anchored Dossier Sheet */}
      {mobileDossierOpen && activeBadge && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#121413]/72 flex items-start justify-center p-2.5 pt-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Badge details"
          onClick={() => setMobileDossierOpen(false)}
        >
          <div
            className="w-full max-w-[520px] rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <BadgeDetailDossier
              badge={activeBadge}
              activities={activities}
              athleteName={athleteName}
              distanceUnit={distanceUnit}
              onSelectActivity={onSelectActivity}
              onCelebrateInPod={onCelebrateInPod}
              onClose={() => setMobileDossierOpen(false)}
              isSignaturePinned={signatureIds.includes(activeBadge.def.id)}
              isQuestPinned={questIds.includes(activeBadge.def.id)}
              onToggleSignature={handleToggleSignature}
              onToggleQuest={handleToggleQuest}
              onReplayCelebration={handleReplayCelebration}
            />
          </div>
        </div>
      )}

      {/* Full-Screen Fireworks Unlock / Replay Celebration */}
      {celebrationItems && celebrationItems.length > 0 && (
        <Suspense fallback={null}>
          <BadgeUnlockFireworksOverlay
            items={celebrationItems}
            activities={activities}
            athleteName={athleteName}
            distanceUnit={distanceUnit}
            onClose={() => setCelebrationItems(null)}
          />
        </Suspense>
      )}
    </section>
  );
};
