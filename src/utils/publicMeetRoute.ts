import type { FanStopwatchHeatPreset } from '../types.ts';
import { sanitizePublicMeetSlug } from './publicMeetSlug.ts';

export { sanitizePublicMeetSlug };

export const FAN_HEAT_PRESET_SESSION_KEY = 'meetready_fan_heat_preset_v1';

export function sanitizeFieldPassCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

/**
 * Resolves `/meet/:slug` or `/?meet=:slug` from window.location.
 * Note: bare `/meet` (without a slug segment) stays untouched for the vanity print QR redirect.
 */
export function getPublicMeetSlugFromLocation(loc?: {
  pathname?: string;
  search?: string;
}): string | null {
  try {
    const target = loc ?? (typeof window !== 'undefined' ? window.location : null);
    if (!target) return null;
    const pathname = String(target.pathname || '');
    const match = pathname.match(/^\/meet\/([a-zA-Z0-9_-]{2,80})\/?$/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim().toLowerCase();
    }
    const params = new URLSearchParams(String(target.search || ''));
    const qMeet = params.get('meet')?.trim();
    if (qMeet && params.get('view') !== 'fan') {
      return sanitizePublicMeetSlug(qMeet) || null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves `/field-pass/:passCode` or `/?fieldPass=:passCode` from window.location.
 */
export function getFieldOfficialPassCodeFromLocation(loc?: {
  pathname?: string;
  search?: string;
}): string | null {
  try {
    const target = loc ?? (typeof window !== 'undefined' ? window.location : null);
    if (!target) return null;
    const pathname = String(target.pathname || '');
    const match = pathname.match(/^\/field-pass\/([a-zA-Z0-9_-]{4,40})\/?$/);
    if (match?.[1]) {
      return sanitizeFieldPassCode(decodeURIComponent(match[1])) || null;
    }
    const params = new URLSearchParams(String(target.search || ''));
    const qPass = params.get('fieldPass')?.trim();
    if (qPass) {
      return sanitizeFieldPassCode(qPass) || null;
    }
    return null;
  } catch {
    return null;
  }
}

export function getPublicAthleteHandleFromLocation(loc?: {
  pathname?: string;
  search?: string;
}): string | null {
  try {
    const target = loc ?? (typeof window !== 'undefined' ? window.location : null);
    if (!target) return null;
    const pathname = String(target.pathname || '');
    const match = pathname.match(/^\/athlete\/([a-zA-Z0-9-]{3,32})\/?$/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim().toLowerCase();
    }
    const params = new URLSearchParams(String(target.search || ''));
    const qHandle = params.get('athlete')?.trim().toLowerCase();
    if (qHandle && /^[a-z0-9-]{3,32}$/.test(qHandle)) {
      return qHandle;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildPublicMeetCompanionUrl(slug: string, origin?: string): string {
  const cleanSlug = sanitizePublicMeetSlug(slug) || 'new';
  const base =
    origin || (typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app');
  return `${base.replace(/\/+$/, '')}/meet/${encodeURIComponent(cleanSlug)}`;
}

export function buildFieldOfficialPassUrl(passCode: string, origin?: string): string {
  const cleanCode = sanitizeFieldPassCode(passCode);
  const base =
    origin || (typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app');
  return `${base.replace(/\/+$/, '')}/field-pass/${encodeURIComponent(cleanCode)}`;
}

export function saveFanStopwatchHeatPreset(preset: FanStopwatchHeatPreset): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(FAN_HEAT_PRESET_SESSION_KEY, JSON.stringify(preset));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function consumeFanStopwatchHeatPreset(): FanStopwatchHeatPreset | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(FAN_HEAT_PRESET_SESSION_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(FAN_HEAT_PRESET_SESSION_KEY);
    const parsed = JSON.parse(raw) as FanStopwatchHeatPreset;
    if (!parsed || !Array.isArray(parsed.runners) || parsed.runners.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
