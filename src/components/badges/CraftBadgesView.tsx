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
}) => {
  const [filterMode, setFilterMode] = useState<FilterMode>('EARNED');
  const [categoryFilter, setCategoryFilter] = useState<CraftBadgeCategory | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(null);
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
  const hiddenDiscovered = useMemo(() => badges.filter((b) => b.def.hidden && b.unlocked).length, [badges]);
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
    // Smart default showcase: highest-tier Breakthroughs & PRs / unlocked badges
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

  const almostThere = useMemo(
    () =>
      [...inProgressBadges]
        .sort((a, b) => b.progressPct - a.progressPct)
        .slice(0, 3),
    [inProgressBadges]
  );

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
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDossierOpen(true);
    }
  };

  const athleteName = athleteProfile?.name || 'Athlete';

  return (
    <section
      data-testid="craft-badges-view"
      aria-label="Craft Badges"
      className="px-3 sm:px-0 pt-2 sm:pt-0 space-y-4 sm:space-y-5 pb-20 md:pb-8"
    >
      {/* Editorial Masthead */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-3 border-b border-[#DDD8CC] dark:border-[#2A2F2D] md:border-b-2 md:border-[#121413] md:dark:border-[#F6F3EC]">
        <div className="space-y-1">
          <h1 className="font-sans font-extrabold tracking-[-0.025em] text-2xl sm:text-[30px] leading-none text-[#121413] dark:text-[#F6F3EC]">
            Badges
          </h1>
          <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <span className="md:hidden">
              <strong className="text-[#1E4D36] dark:text-[#D8FF2A]">{earnedBadges.length}</strong> earned · {inProgressBadges.length} in progress
            </span>
            <span className="hidden md:inline">
              <strong className="text-[#1E4D36] dark:text-[#D8FF2A]">{earnedBadges.length}</strong> / {badges.length} earned ·{' '}
              {hiddenDiscovered} / {hiddenTotal} hidden discovered · {inProgressBadges.length} in progress
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <label className="relative flex items-center flex-1 md:w-[290px]">
            <MagnifyingGlass className="w-4 h-4 text-[#57544D] dark:text-[#A39E93] absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search badges..."
              aria-label="Search badges"
              data-testid="badges-search-input"
              className="w-full min-h-[44px] md:min-h-[38px] pl-9 pr-8 rounded-full bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC] placeholder:text-[#78736A]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-1.5 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </label>
          <button
            type="button"
            aria-expanded={mobileCatsOpen}
            onClick={() => setMobileCatsOpen((v) => !v)}
            className={`md:hidden shrink-0 min-h-[44px] px-3.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
              categoryFilter !== 'ALL' || mobileCatsOpen
                ? 'border-[#121413] bg-[#121413] text-[#F6F3EC] dark:border-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
            }`}
          >
            {categoryFilter === 'ALL' ? 'Categories' : CRAFT_BADGE_CATEGORY_LABELS[categoryFilter]}
          </button>
        </div>
      </div>

      {/* Signature 4 Trophy Case Showcase */}
      {signatureBadges.length > 0 && (
        <div
          data-testid="signature-trophy-case"
          className="rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-3 sm:p-4 space-y-2.5"
        >
          <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.07em] text-[#57544D] dark:text-[#A39E93]">
              Signature Trophy Case · {signatureBadges.length}/4
            </span>
            <span className="hidden sm:inline font-mono text-xs text-[#57544D] dark:text-[#A39E93]">
              Shown on your Profile &amp; Pod
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
            {signatureBadges.map((b) => {
              const bTier = b.tier || 1;
              return (
              <button
                key={`sig-${b.def.id}`}
                type="button"
                onClick={() => handleSelectCard(b.def.id)}
                className="flex items-center gap-2 sm:gap-2.5 p-2 rounded-lg border border-[#E2DDD1] dark:border-[#2A2F2D] bg-[#F6F3EC] dark:bg-[#131614] hover:border-[#1E4D36] dark:hover:border-[#D8FF2A] text-left cursor-pointer min-w-0 transition-colors"
              >
                <span className="sm:hidden shrink-0">
                  <CraftBadgeEmblem
                    kind={b.def.emblemKind}
                    accentHex={b.def.accentHex}
                    unlocked
                    tier={b.tier}
                    earnedCurrentYear={b.earnedCurrentYear}
                    showTierPip={bTier >= 2}
                    size={38}
                  />
                </span>
                <span className="hidden sm:inline-flex shrink-0">
                  <CraftBadgeEmblem
                    kind={b.def.emblemKind}
                    accentHex={b.def.accentHex}
                    unlocked
                    tier={b.tier}
                    earnedCurrentYear={b.earnedCurrentYear}
                    showTierPip={bTier >= 2}
                    size={46}
                  />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#121413] dark:text-[#F6F3EC] truncate">
                    {b.def.name}
                  </div>
                  <div className="font-mono text-[11px] text-[#1E4D36] dark:text-[#D8FF2A] truncate tabular-nums">
                    {bTier >= 2 ? (
                      <>
                        <span className="sm:hidden">{CRAFT_BADGE_TIER_LABELS[bTier]}</span>
                        <span className="hidden sm:inline">
                          Level {bTier} · {CRAFT_BADGE_TIER_LABELS[bTier]}
                        </span>
                      </>
                    ) : (
                      <span>{b.metricHighlight || b.evidenceSummary}</span>
                    )}
                  </div>
                </div>
              </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 11-Category Craft Breakdown Strip (collapsible on mobile) */}
      <div
        role="group"
        aria-label="Filter by badge category"
        className={`${mobileCatsOpen ? 'flex' : 'hidden'} md:flex gap-2 overflow-x-auto pb-1 -mx-1 px-1`}
      >
        <button
          type="button"
          aria-pressed={categoryFilter === 'ALL'}
          onClick={() => setCategoryFilter('ALL')}
          className={`shrink-0 min-h-[44px] px-3.5 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap cursor-pointer ${
            categoryFilter === 'ALL'
              ? 'bg-[#121413] border-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:border-[#F6F3EC] dark:text-[#121413]'
              : 'bg-[#F6F3EC] dark:bg-[#171A18] border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#202422]'
          }`}
        >
          <div className="text-[11px] font-bold whitespace-nowrap">All Craft</div>
          <div className="font-mono text-[11px] opacity-80 tabular-nums whitespace-nowrap">
            {earnedBadges.length}/{badges.length}
          </div>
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
              className={`shrink-0 min-h-[44px] min-w-[120px] px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap cursor-pointer space-y-1 ${
                active
                  ? 'bg-[#121413] border-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:border-[#F6F3EC] dark:text-[#121413]'
                  : 'bg-[#F6F3EC] dark:bg-[#171A18] border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#202422]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold whitespace-nowrap">{c.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums whitespace-nowrap">
                  {c.earned}/{c.total}
                </span>
              </div>
              <div className={`h-[2px] w-full overflow-hidden ${active ? 'bg-white/25 dark:bg-black/20' : 'bg-[#E2DDD1] dark:bg-[#2C312E]'}`}>
                <div
                  className="h-full"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: active ? '#D8FF2A' : '#1E4D36',
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Almost There Next-Up Strip (desktop or when mobile Categories expanded) */}
      {almostThere.length > 0 && categoryFilter === 'ALL' && !query && (
        <div className="hidden md:flex flex-wrap items-center gap-2 py-2 border-y border-[#E2DDD1] dark:border-[#2C312E]">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#B83A24] dark:text-[#D8FF2A] pr-1">
            Almost There
          </span>
          {almostThere.map((b) => (
            <button
              key={b.def.id}
              type="button"
              onClick={() => handleSelectCard(b.def.id)}
              className="min-h-[36px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#F6F3EC] dark:bg-[#171A18] inline-flex items-center gap-2 text-xs whitespace-nowrap hover:border-[#B83A24] dark:hover:border-[#D8FF2A] transition-colors cursor-pointer"
            >
              <span className="font-bold text-[#121413] dark:text-[#F6F3EC]">{b.def.name}</span>
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {b.progressLabel}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-[#DDD8CC] dark:border-[#2A2F2D]">
        <div
          role="group"
          aria-label="Badge status filter"
          className="flex items-center gap-2 sm:gap-4 text-xs overflow-x-auto flex-nowrap whitespace-nowrap [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,black_88%,transparent)] pr-6"
        >
          {(
            [
              { id: 'EARNED', label: `Earned ${earnedBadges.length}`, mobileLabel: `Earned ${earnedBadges.length}` },
              { id: 'UPGRADEABLE', label: `Upgradeable ${upgradeableBadges.length}`, mobileLabel: `Upgrade ${upgradeableBadges.length}` },
              { id: 'ALL', label: `All ${badges.length}`, mobileLabel: `All ${badges.length}` },
              { id: 'IN_PROGRESS', label: `In progress ${inProgressBadges.length}`, mobileLabel: `In progress ${inProgressBadges.length}` },
              { id: 'HIDDEN', label: `Hidden ${hiddenTotal}`, mobileLabel: `Hidden ${hiddenTotal}` },
              { id: 'LOCKED', label: `Locked ${badges.length - earnedBadges.length}`, mobileLabel: `Locked ${badges.length - earnedBadges.length}` },
            ] as Array<{ id: FilterMode; label: string; mobileLabel: string }>
          ).map((f) => {
            const active = filterMode === f.id;
            return (
              <button
                key={f.id}
                type="button"
                data-testid={`badges-filter-${f.id.toLowerCase()}`}
                aria-pressed={active}
                onClick={() => setFilterMode(f.id)}
                className={`min-h-[44px] sm:min-h-[36px] px-1.5 sm:px-0 pb-1 font-semibold border-t-0 border-l-0 border-r-0 border-b-2 whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                  active
                    ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC] dark:border-[#D8FF2A]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                <span className="sm:hidden">{f.mobileLabel}</span>
                <span className="hidden sm:inline">{f.label}</span>
              </button>
            );
          })}
        </div>
        <span className="hidden sm:inline shrink-0 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {filtered.length} shown
        </span>
      </div>

      {/* Main Split: Category-Grouped Compact Horizontal Card Grid + Sticky Provenance Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        <div data-testid="craft-badges-wall" className="space-y-6">
          {groupedByCategory.map((group) => (
            <div
              key={group.cat}
              data-testid={`badge-category-group-${group.cat.toLowerCase()}`}
              className="space-y-2.5"
            >
              <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-[#CFC9BC] dark:border-[#2C312E]">
                <h2 className="font-sans text-xs font-extrabold uppercase tracking-[0.06em] text-[#121413] dark:text-[#F6F3EC]">
                  {group.label}
                </h2>
                <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                  {group.earnedInCat} / {group.totalInCat} earned
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {group.items.map((b) => {
                  const isSelected = activeBadge?.def.id === b.def.id;
                  return (
                    <button
                      key={b.def.id}
                      type="button"
                      data-testid={`craft-badge-${b.def.id}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectCard(b.def.id)}
                      className={`p-2.5 rounded-lg border text-left flex items-start gap-2.5 transition-colors cursor-pointer min-w-0 ${
                        isSelected
                          ? 'border-[#1E4D36] dark:border-[#86EFAC] bg-[#EDE9DF] dark:bg-[#202422]'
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
                        showTierPip={b.unlocked && (b.tier || 1) >= 2}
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
                              ? (b.tier || 1) >= 2
                                ? `${b.repeatCount && b.repeatCount > 1 ? `×${b.repeatCount} · ` : ''}${CRAFT_BADGE_TIER_LABELS[b.tier || 1]}`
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
                            {(b.tier || 1) < 5 && (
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
                              <div
                                className="h-full bg-[#B83A24]"
                                style={{ width: `${b.progressPct}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums shrink-0">
                              {b.progressLabel}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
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

        {/* Sticky Desktop Dossier */}
        <div className="hidden lg:block sticky top-16">
          <BadgeDetailDossier
            badge={activeBadge}
            activities={activities}
            athleteName={athleteName}
            distanceUnit={distanceUnit}
            onSelectActivity={onSelectActivity}
            isSignaturePinned={activeBadge ? signatureIds.includes(activeBadge.def.id) : false}
            isQuestPinned={activeBadge ? questIds.includes(activeBadge.def.id) : false}
            onToggleSignature={handleToggleSignature}
            onToggleQuest={handleToggleQuest}
            onReplayCelebration={handleReplayCelebration}
          />
        </div>
      </div>

      {/* Mobile Dossier Modal */}
      {mobileDossierOpen && activeBadge && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#121413]/72 flex items-end sm:items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Badge details"
          onClick={() => setMobileDossierOpen(false)}
        >
          <div
            className="w-full max-w-[520px] max-h-[88vh] overflow-y-auto rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <BadgeDetailDossier
              badge={activeBadge}
              activities={activities}
              athleteName={athleteName}
              distanceUnit={distanceUnit}
              onSelectActivity={onSelectActivity}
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
