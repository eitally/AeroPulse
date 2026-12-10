import {
  hydrateNativeSessionToken,
  isNativeCapacitorApp,
  persistNativeSessionToken,
} from './nativeMobileBridge.ts';
import { STORAGE_KEYS } from './storageKeys.ts';

const DEFAULT_NATIVE_API_BASE_URL = 'https://meetready.app';
const PKCE_VERIFIER_STORAGE_KEY = 'meetready_native_pkce_verifier';

let memoryTransportToken: string | null = null;
let fetchPatched = false;
let originalFetch: typeof fetch | null = null;

function readEnvApiBaseUrl(): string | undefined {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return metaEnv?.VITE_API_BASE_URL;
  } catch {
    return undefined;
  }
}

export function getNativeApiBaseUrl(): string {
  const configured = String(readEnvApiBaseUrl() || '').trim().replace(/\/+$/, '');
  if (configured.startsWith('https://') || configured.startsWith('http://')) {
    return configured;
  }
  return DEFAULT_NATIVE_API_BASE_URL;
}

export function getNativeTransportToken(): string | null {
  if (memoryTransportToken) return memoryTransportToken;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEYS.SESSION_TOKEN)?.trim();
      if (stored) {
        memoryTransportToken = stored;
        return stored;
      }
    } catch {
      // ignore storage failure
    }
  }
  return null;
}

export function setNativeTransportToken(token: string | null): void {
  const clean = token?.trim() || null;
  memoryTransportToken = clean;
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        window.localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, clean);
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
      }
    } catch {
      // ignore
    }
  }
}

export function clearNativeTransportToken(): void {
  setNativeTransportToken(null);
}

export function resolveNativeFetchUrl(input: string): string {
  if (!isNativeCapacitorApp()) return input;
  if (input.startsWith('/api/') || input === '/api' || input.startsWith('/auth/') || input === '/auth') {
    return `${getNativeApiBaseUrl()}${input}`;
  }
  return input;
}

function shouldAttachAuthHeaders(resolvedUrl: string): boolean {
  if (resolvedUrl.startsWith('/api/') || resolvedUrl.startsWith('/auth/')) return true;
  const base = getNativeApiBaseUrl();
  return (
    resolvedUrl.startsWith(`${base}/api/`) ||
    resolvedUrl.startsWith(`${base}/auth/`) ||
    resolvedUrl.startsWith('https://meetready.app/api/') ||
    resolvedUrl.startsWith('https://meetready.app/auth/')
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createNativePkceChallenge(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const verifierBytes = new Uint8Array(32);
  crypto.getRandomValues(verifierBytes);
  const codeVerifier = bytesToBase64Url(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = bytesToBase64Url(new Uint8Array(digest));
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, codeVerifier);
    } catch {
      // ignore
    }
  }
  return { codeVerifier, codeChallenge };
}

export async function exchangeNativeAuthCode(code: string): Promise<string | null> {
  const cleanCode = code.trim();
  if (!cleanCode) return null;
  let codeVerifier: string | undefined;
  if (typeof sessionStorage !== 'undefined') {
    try {
      codeVerifier = sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY)?.trim() || undefined;
      sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  try {
    const fetchFn =
      typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch : fetch;
    const resp = await fetchFn(resolveNativeFetchUrl('/api/auth/native/exchange'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: cleanCode, ...(codeVerifier ? { codeVerifier } : {}) }),
    });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; sessionToken?: string };
    const token = json.sessionToken?.trim();
    if (!json.ok || !token) return null;
    setNativeTransportToken(token);
    await persistNativeSessionToken(token);
    return token;
  } catch {
    return null;
  }
}

export async function installNativeApiTransport(): Promise<void> {
  if (!isNativeCapacitorApp() || typeof window === 'undefined') return;

  const hydrated = await hydrateNativeSessionToken();
  if (hydrated) {
    setNativeTransportToken(hydrated);
  }

  if (fetchPatched || typeof window.fetch !== 'function') return;
  originalFetch = window.fetch.bind(window);
  fetchPatched = true;

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const baseFetch = originalFetch!;
    if (typeof input === 'string') {
      const resolvedUrl = resolveNativeFetchUrl(input);
      if (shouldAttachAuthHeaders(resolvedUrl)) {
        const token = getNativeTransportToken();
        if (token) {
          const headers = new Headers(init?.headers || undefined);
          if (!headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${token}`);
          }
          if (!headers.has('x-session-token')) {
            headers.set('x-session-token', token);
          }
          return baseFetch(resolvedUrl, { ...init, headers });
        }
      }
      return baseFetch(resolvedUrl, init);
    }

    if (input instanceof URL) {
      return baseFetch(input, init);
    }

    // Request object
    const rawUrl = input.url;
    const resolvedUrl = resolveNativeFetchUrl(rawUrl);
    if (shouldAttachAuthHeaders(resolvedUrl)) {
      const token = getNativeTransportToken();
      const headers = new Headers(input.headers);
      if (init?.headers) {
        new Headers(init.headers).forEach((val, key) => headers.set(key, val));
      }
      if (token) {
        if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
        if (!headers.has('x-session-token')) headers.set('x-session-token', token);
      }
      const nextReq =
        resolvedUrl !== rawUrl ? new Request(resolvedUrl, { ...init, headers }) : input;
      return baseFetch(nextReq, resolvedUrl === rawUrl ? { ...init, headers } : undefined);
    }
    return baseFetch(input, init);
  };
}

export function resetNativeApiTransportForTest(): void {
  if (fetchPatched && originalFetch && typeof window !== 'undefined') {
    window.fetch = originalFetch;
  }
  fetchPatched = false;
  originalFetch = null;
  memoryTransportToken = null;
}
