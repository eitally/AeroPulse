import type { CraftBadgeEvaluation, CraftBadgeTier } from '../types';

export const SIGNATURE_BADGES_STORAGE_KEY = 'meetready_signature_badges_v1';
export const PINNED_QUEST_BADGES_STORAGE_KEY = 'meetready_pinned_badge_quests_v1';
export const SEEN_BADGE_TIERS_STORAGE_KEY = 'meetready_seen_badge_tiers_v1';

export const MAX_SIGNATURE_BADGES = 4;
export const MAX_PINNED_QUEST_BADGES = 3;

export interface BadgeUnlockCelebrationItem {
  badge: CraftBadgeEvaluation;
  kind: 'NEW_BADGE' | 'TIER_UP';
  previousTier: CraftBadgeTier;
  newTier: CraftBadgeTier;
}

function readStringArray(key: string): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeStringArray(key: string, values: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore storage quota errors
  }
}

export function readSignatureBadgeIds(): string[] {
  return readStringArray(SIGNATURE_BADGES_STORAGE_KEY).slice(0, MAX_SIGNATURE_BADGES);
}

export function toggleSignatureBadgeId(badgeId: string): string[] {
  const cur = readSignatureBadgeIds();
  const next = cur.includes(badgeId)
    ? cur.filter((id) => id !== badgeId)
    : [...cur, badgeId].slice(-MAX_SIGNATURE_BADGES);
  writeStringArray(SIGNATURE_BADGES_STORAGE_KEY, next);
  return next;
}

export function readPinnedQuestBadgeIds(): string[] {
  return readStringArray(PINNED_QUEST_BADGES_STORAGE_KEY).slice(0, MAX_PINNED_QUEST_BADGES);
}

export function togglePinnedQuestBadgeId(badgeId: string): string[] {
  const cur = readPinnedQuestBadgeIds();
  const next = cur.includes(badgeId)
    ? cur.filter((id) => id !== badgeId)
    : [...cur, badgeId].slice(-MAX_PINNED_QUEST_BADGES);
  writeStringArray(PINNED_QUEST_BADGES_STORAGE_KEY, next);
  return next;
}

export function readSeenBadgeTiers(): Record<string, CraftBadgeTier> | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SEEN_BADGE_TIERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: Record<string, CraftBadgeTier> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && v >= 0 && v <= 4) {
        out[k] = v as CraftBadgeTier;
      }
    }
    return out;
  } catch {
    return null;
  }
}

export function markBadgeTiersSeen(evaluations: CraftBadgeEvaluation[]): void {
  if (typeof localStorage === 'undefined') return;
  const map: Record<string, CraftBadgeTier> = {};
  for (const ev of evaluations) {
    const tier: CraftBadgeTier = ev.unlocked ? (ev.tier || 1) : 0;
    map[ev.def.id] = tier;
  }
  try {
    localStorage.setItem(SEEN_BADGE_TIERS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Detects newly earned badges or tier evolutions since the last seen baseline.
 * On first visit (no baseline stored yet), seeds the baseline silently for older history
 * and ONLY returns fresh unlocks earned within the last 48 hours so veterans aren't
 * blasted with 65 legacy fireworks at once.
 */
export function detectNewBadgeUnlocks(
  evaluations: CraftBadgeEvaluation[],
  nowMs: number = Date.now()
): BadgeUnlockCelebrationItem[] {
  const seen = readSeenBadgeTiers();
  const DAY_MS = 86_400_000;
  const items: BadgeUnlockCelebrationItem[] = [];

  if (!seen) {
    // First-run baseline: only celebrate genuinely recent unlocks (<= 48h old)
    for (const ev of evaluations) {
      if (!ev.unlocked) continue;
      const newTier: CraftBadgeTier = ev.tier || 1;
      const iso = ev.unlockedAtIso;
      if (iso && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
        const ms = Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
        if (Number.isFinite(ms) && nowMs - ms <= 2 * DAY_MS && ms <= nowMs + DAY_MS) {
          items.push({ badge: ev, kind: 'NEW_BADGE', previousTier: 0, newTier });
        }
      }
    }
    // Seed baseline silently if nothing fresh was found so future unlocks diff cleanly
    if (items.length === 0) {
      markBadgeTiersSeen(evaluations);
    }
  } else {
    for (const ev of evaluations) {
      const newTier: CraftBadgeTier = ev.unlocked ? (ev.tier || 1) : 0;
      const prevTier: CraftBadgeTier = seen[ev.def.id] ?? 0;
      if (newTier > prevTier) {
        items.push({
          badge: ev,
          kind: prevTier === 0 ? 'NEW_BADGE' : 'TIER_UP',
          previousTier: prevTier,
          newTier,
        });
      }
    }
  }

  // Prioritize Breakthroughs & PRs, then higher tiers, then tier-ups
  items.sort((a, b) => {
    const aPr = a.badge.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
    const bPr = b.badge.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
    if (aPr !== bPr) return bPr - aPr;
    if (a.newTier !== b.newTier) return b.newTier - a.newTier;
    return (b.kind === 'TIER_UP' ? 1 : 0) - (a.kind === 'TIER_UP' ? 1 : 0);
  });

  return items.slice(0, 8);
}
