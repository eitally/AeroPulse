export type ClientErrorKind = 'error' | 'unhandledrejection' | 'react_boundary';

export interface ClientErrorReportInput {
  kind?: ClientErrorKind;
  name?: string;
  message: string;
  stack?: string;
  componentStack?: string;
  route?: string;
}

const CLIENT_ERROR_ENDPOINT = '/api/client-errors';
const APP_VERSION = '2.1.0';
const MAX_REPORTS_PER_MINUTE = 5;
const THROTTLE_WINDOW_MS = 60_000;

const sentTimestampsMs: number[] = [];
const recentFingerprints = new Map<string, number>();
let globalListenersInstalled = false;

export function sanitizeClientErrorText(raw: unknown, maxLen = 400): string {
  return String(raw ?? '')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[REDACTED_JWT]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(
      /([?&](?:token|code|secret|key|t|password|passwd|auth|cookie|sig|signature)=)[^&\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .slice(0, maxLen);
}

function getSafeCurrentRoute(): string {
  if (typeof window === 'undefined' || !window.location) return '/';
  return sanitizeClientErrorText(window.location.pathname || '/', 160);
}

function pruneWindowState(now: number): void {
  while (sentTimestampsMs.length > 0 && now - sentTimestampsMs[0] >= THROTTLE_WINDOW_MS) {
    sentTimestampsMs.shift();
  }
  for (const [fp, ts] of recentFingerprints.entries()) {
    if (now - ts >= THROTTLE_WINDOW_MS) {
      recentFingerprints.delete(fp);
    }
  }
}

export function resetClientErrorReporterForTests(): void {
  sentTimestampsMs.length = 0;
  recentFingerprints.clear();
  globalListenersInstalled = false;
}

export function reportClientError(input: ClientErrorReportInput): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

    const kind: ClientErrorKind = input.kind || 'error';
    const name = sanitizeClientErrorText(input.name || 'Error', 80);
    const message = sanitizeClientErrorText(input.message, 400).trim();
    if (!message) return false;

    const now = Date.now();
    pruneWindowState(now);

    if (sentTimestampsMs.length >= MAX_REPORTS_PER_MINUTE) {
      return false;
    }

    const fingerprint = `${kind}|${name}|${message.slice(0, 160)}`;
    if (recentFingerprints.has(fingerprint)) {
      return false;
    }

    sentTimestampsMs.push(now);
    recentFingerprints.set(fingerprint, now);

    const payload = {
      kind,
      name,
      message,
      ...(input.stack ? { stack: sanitizeClientErrorText(input.stack, 1800) } : {}),
      ...(input.componentStack
        ? { componentStack: sanitizeClientErrorText(input.componentStack, 1000) }
        : {}),
      route: input.route ? sanitizeClientErrorText(input.route.split('?')[0], 160) : getSafeCurrentRoute(),
      appVersion: APP_VERSION,
    };

    const body = JSON.stringify(payload);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(CLIENT_ERROR_ENDPOINT, blob)) {
          return true;
        }
      } catch {
        // fall through to keepalive fetch
      }
    }

    if (typeof fetch === 'function') {
      void fetch(CLIENT_ERROR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => undefined);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export function installGlobalClientErrorListeners(): () => void {
  if (typeof window === 'undefined' || globalListenersInstalled) {
    return () => undefined;
  }
  globalListenersInstalled = true;

  const onWindowError = (event: ErrorEvent): void => {
    const err = event.error instanceof Error ? event.error : null;
    const fallbackLocation = event.filename
      ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
      : undefined;
    reportClientError({
      kind: 'error',
      name: err?.name || 'Error',
      message: err?.message || event.message || 'Unhandled window error',
      stack: err?.stack || fallbackLocation,
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const reason: unknown = event.reason;
    if (reason instanceof Error) {
      reportClientError({
        kind: 'unhandledrejection',
        name: reason.name || 'UnhandledRejection',
        message: reason.message || 'Unhandled promise rejection',
        stack: reason.stack,
      });
      return;
    }
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason === 'object' && 'message' in reason
          ? String((reason as { message?: unknown }).message || 'Unhandled promise rejection')
          : 'Unhandled promise rejection';
    reportClientError({
      kind: 'unhandledrejection',
      name: 'UnhandledRejection',
      message: msg,
    });
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  return () => {
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    globalListenersInstalled = false;
  };
}
