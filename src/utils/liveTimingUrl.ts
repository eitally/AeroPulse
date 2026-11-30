export type LiveTimingProvider =
  | 'ATHLETIC_LIVE'
  | 'MILESPLIT_LIVE'
  | 'FINISHED_RESULTS'
  | 'FLASH_RESULTS'
  | 'PT_TIMING'
  | 'DIRECT_ATHLETICS'
  | 'LIVE_RUNNING_RESULTS'
  | 'CUSTOM';

export interface LiveTimingProviderMeta {
  provider: LiveTimingProvider;
  label: string;
  isRecognized: boolean;
}

const KNOWN_PROVIDERS: ReadonlyArray<{
  hostPatterns: RegExp[];
  provider: LiveTimingProvider;
  label: string;
}> = [
  {
    hostPatterns: [/(^|\.)live\.athletic\.net$/i, /(^|\.)anet\.live$/i, /(^|\.)athletic\.net$/i],
    provider: 'ATHLETIC_LIVE',
    label: 'AthleticLIVE',
  },
  {
    hostPatterns: [/(^|\.)milesplit\.live$/i, /(^|\.)live\.milesplit\.com$/i, /(^|\.)milesplit\.com$/i],
    provider: 'MILESPLIT_LIVE',
    label: 'MileSplit Live',
  },
  {
    hostPatterns: [/(^|\.)finishedresults\.com$/i],
    provider: 'FINISHED_RESULTS',
    label: 'Finished Results',
  },
  {
    hostPatterns: [/(^|\.)flashresults\.com$/i],
    provider: 'FLASH_RESULTS',
    label: 'Flash Results',
  },
  {
    hostPatterns: [/(^|\.)pttiming\.com$/i],
    provider: 'PT_TIMING',
    label: 'PT Timing',
  },
  {
    hostPatterns: [/(^|\.)directathletics\.com$/i, /(^|\.)tfrrs\.org$/i],
    provider: 'DIRECT_ATHLETICS',
    label: 'DirectAthletics / TFRRS',
  },
  {
    hostPatterns: [/(^|\.)liverunningresults\.com$/i, /(^|\.)rtspt\.com$/i, /(^|\.)lancertiming\.com$/i, /(^|\.)adkinstrak\.com$/i, /(^|\.)timinginc\.com$/i],
    provider: 'LIVE_RUNNING_RESULTS',
    label: 'Live Timing',
  },
];

function isBlockedLocalOrPrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

export function isSafePublicHttpsUrl(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return false;
    if (isBlockedLocalOrPrivateHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function resolveLiveTimingProvider(rawUrl?: string | null): LiveTimingProviderMeta {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { provider: 'CUSTOM', label: 'Live Timing', isRecognized: false };
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    for (const entry of KNOWN_PROVIDERS) {
      if (entry.hostPatterns.some((re) => re.test(host))) {
        return {
          provider: entry.provider,
          label: entry.label,
          isRecognized: true,
        };
      }
    }
  } catch {
    // fallback below
  }
  return { provider: 'CUSTOM', label: 'Live Timing', isRecognized: false };
}

export function formatLiveTimingDisplayLabel(
  rawUrl?: string | null,
  customLabel?: string | null
): string {
  const cleanCustom = String(customLabel || '').trim();
  if (cleanCustom) return cleanCustom;
  return resolveLiveTimingProvider(rawUrl).label;
}
