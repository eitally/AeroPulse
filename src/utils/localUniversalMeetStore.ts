import type { PublicMeetProgramPayload } from '../types.ts';
import { sanitizePublicMeetSlug } from './publicMeetSlug.ts';

export const LOCAL_PUBLIC_MEETS_STORAGE_KEY = 'meetready_local_public_meets_v1';

function readLocalPublicMeetsMap(): Record<string, PublicMeetProgramPayload> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(LOCAL_PUBLIC_MEETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PublicMeetProgramPayload>;
  } catch {
    return {};
  }
}

/** Persists up to 20 offline universal meet programs in browser localStorage. */
export function saveLocalUniversalMeet(program: PublicMeetProgramPayload): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const cleanSlug = sanitizePublicMeetSlug(program.slug);
    if (!cleanSlug) return;
    const existing = readLocalPublicMeetsMap();
    existing[cleanSlug] = {
      ...program,
      slug: cleanSlug,
      updatedAt: program.updatedAt || new Date().toISOString(),
    };
    // Cap to latest 20 local meets to keep localStorage bounded
    const sorted = Object.values(existing)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, 20);
    const trimmed: Record<string, PublicMeetProgramPayload> = {};
    for (const item of sorted) {
      trimmed[item.slug] = item;
    }
    window.localStorage.setItem(LOCAL_PUBLIC_MEETS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

/** Loads a cached universal meet program from browser localStorage by slug. */
export function loadLocalUniversalMeet(slug: string): PublicMeetProgramPayload | null {
  const cleanSlug = sanitizePublicMeetSlug(slug);
  if (!cleanSlug) return null;
  const map = readLocalPublicMeetsMap();
  return map[cleanSlug] || null;
}

/** Lists locally stored universal meet programs ordered newest-first. */
export function listLocalUniversalMeets(): PublicMeetProgramPayload[] {
  const map = readLocalPublicMeetsMap();
  return Object.values(map).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
}
