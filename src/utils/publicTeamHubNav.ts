import { useCallback, useEffect, useState } from 'react';

/**
 * Matches `/team/<slugOrCode>`, `/team/<slugOrCode>/`, `#team/<slugOrCode>`, or `#team/<slugOrCode>/`.
 */
export function extractPublicTeamSlug(pathname: string, hash: string): string | null {
  const pathMatch = (pathname || '').trim().match(/^\/team\/([^/?#]+)\/?$/i);
  if (pathMatch?.[1]) {
    return decodeURIComponent(pathMatch[1]).trim();
  }
  const cleanHash = (hash || '').trim().replace(/^#/, '');
  const hashMatch = cleanHash.match(/^team\/([^/?#]+)\/?$/i);
  if (hashMatch?.[1]) {
    return decodeURIComponent(hashMatch[1]).trim();
  }
  return null;
}

export function openPublicTeamHubRoute(slugOrCode: string): void {
  if (typeof window === 'undefined') return;
  const cleanSlug = encodeURIComponent(slugOrCode.trim());
  const nextPath = `/team/${cleanSlug}`;
  if (window.location.pathname !== nextPath) {
    const preservedSearch = window.location.search || '';
    window.history.pushState({}, '', `${nextPath}${preservedSearch}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function exitPublicTeamHubRoute(targetHash?: string): void {
  if (typeof window === 'undefined') return;
  const cleanHash = targetHash ? targetHash.replace(/^#/, '').trim() : '';
  const search = window.location.search || '';
  const nextUrl = cleanHash ? `/${search}#${cleanHash}` : `/${search}`;
  window.history.pushState({}, '', nextUrl);
  window.dispatchEvent(new PopStateEvent('popstate'));
  if (cleanHash && typeof HashChangeEvent !== 'undefined') {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function usePublicTeamHubRoute(): {
  publicTeamSlug: string | null;
  openPublicTeamHub: (slugOrCode: string) => void;
  closePublicTeamHub: (targetHash?: string) => void;
} {
  const [publicTeamSlug, setPublicTeamSlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return extractPublicTeamSlug(window.location.pathname, window.location.hash);
  });

  useEffect(() => {
    const sync = () => {
      setPublicTeamSlug(extractPublicTeamSlug(window.location.pathname, window.location.hash));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  const openPublicTeamHub = useCallback((slugOrCode: string) => {
    openPublicTeamHubRoute(slugOrCode);
    setPublicTeamSlug(slugOrCode.trim());
  }, []);

  const closePublicTeamHub = useCallback((targetHash?: string) => {
    exitPublicTeamHubRoute(targetHash);
    setPublicTeamSlug(null);
  }, []);

  return { publicTeamSlug, openPublicTeamHub, closePublicTeamHub };
}
