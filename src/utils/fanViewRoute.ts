import { useCallback, useEffect, useState } from 'react';

export function isFanViewUrl(loc?: Pick<Location, 'pathname' | 'search' | 'hash'>): boolean {
  try {
    const target = loc || (typeof window !== 'undefined' ? window.location : null);
    if (!target) return false;
    const path = (target.pathname || '').replace(/\/+$/, '').toLowerCase();
    if (path === '/fan' || path === '/fan-stopwatch' || path === '/stopwatch') return true;
    const params = new URLSearchParams(target.search || '');
    if (params.get('view')?.toLowerCase() === 'fan') return true;
    const hash = (target.hash || '').replace(/^#/, '').split('?')[0].toLowerCase();
    if (hash === 'fan') return true;
    return false;
  } catch {
    return false;
  }
}

export function useFanViewRoute() {
  const [isFanRoute, setIsFanRoute] = useState<boolean>(() => isFanViewUrl());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setIsFanRoute(isFanViewUrl());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  const openFanView = useCallback(() => {
    setIsFanRoute(true);
    try {
      if (typeof window !== 'undefined') {
        const nextUrl = `${window.location.pathname}?view=fan#fan`;
        window.history.pushState(null, '', nextUrl);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const closeFanView = useCallback(() => {
    setIsFanRoute(false);
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        params.delete('view');
        const nextSearch = params.toString();
        const nextPath =
          window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/fan'
            ? '/'
            : window.location.pathname;
        window.history.replaceState(
          null,
          '',
          `${nextPath}${nextSearch ? `?${nextSearch}` : ''}`
        );
      }
    } catch {
      // ignore history errors
    }
  }, []);

  return { isFanRoute, openFanView, closeFanView };
}
