import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export interface ParsedSentryDsn {
  storeUrl: string;
  publicKey: string;
  projectId: string;
}

export interface ServerObservabilityContext {
  scope?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  requestId?: string;
}

export type StructuredLogMeta = Record<string, string | number | boolean | null | undefined>;

export interface StructuredRequestLog {
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  slow?: boolean;
}

export interface ClientErrorPayload {
  kind?: 'error' | 'unhandledrejection' | 'react_boundary';
  name?: string;
  message: string;
  stack?: string;
  componentStack?: string;
  route?: string;
  appVersion?: string;
}

export interface ClientErrorContext {
  requestId?: string;
  userAgent?: string;
}

interface SentryStackFrame {
  filename: string;
  function: string;
  lineno?: number;
  colno?: number;
}

const APP_VERSION = '2.1.0';
const SENTRY_FLUSH_TIMEOUT_MS = 1500;
const SLOW_REQUEST_THRESHOLD_MS = 2000;

export function getMeetReadyRelease(): string {
  const override = process.env.SENTRY_RELEASE?.trim();
  if (override) return override;
  return `meetready@${APP_VERSION}`;
}

export function sanitizeTelemetryString(raw: string, maxLen = 300): string {
  return String(raw || '')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[REDACTED_JWT]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(
      /([?&](?:token|code|secret|key|t|password|passwd|auth|cookie|sig|signature)=)[^&\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/((?:cookie|authorization|x-api-key)\s*[:=]\s*)[^\r\n;]+/gi, '$1[REDACTED]')
    .slice(0, maxLen);
}

function sanitizeMeta(meta: StructuredLogMeta = {}): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined || v === null) continue;
    const cleanKey = String(k).replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
    if (!cleanKey) continue;
    if (typeof v === 'string') {
      out[cleanKey] = sanitizeTelemetryString(v, 240);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[cleanKey] = v;
    } else if (typeof v === 'boolean') {
      out[cleanKey] = v;
    }
  }
  return out;
}

function parseStackFramesForSentry(rawStack?: string): SentryStackFrame[] {
  if (!rawStack || typeof rawStack !== 'string') return [];
  const lines = rawStack.split('\n').slice(0, 30);
  const frames: SentryStackFrame[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const line = sanitizeTelemetryString(trimmed, 240);
    const v8Match = /^at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/.exec(line);
    if (v8Match) {
      frames.push({
        function: sanitizeTelemetryString(v8Match[1] || '<anonymous>', 120),
        filename: sanitizeTelemetryString(v8Match[2] || '<unknown>', 180),
        lineno: Number(v8Match[3]) || undefined,
        colno: Number(v8Match[4]) || undefined,
      });
      continue;
    }
    const safariMatch = /^([^@]*)@(.+?):(\d+):(\d+)$/.exec(line);
    if (safariMatch) {
      frames.push({
        function: sanitizeTelemetryString(safariMatch[1] || '<anonymous>', 120),
        filename: sanitizeTelemetryString(safariMatch[2] || '<unknown>', 180),
        lineno: Number(safariMatch[3]) || undefined,
        colno: Number(safariMatch[4]) || undefined,
      });
      continue;
    }
    if (line.startsWith('at ')) {
      frames.push({
        function: sanitizeTelemetryString(line.slice(3), 120),
        filename: '<native>',
      });
    }
  }
  // Sentry expects oldest frame first (reverse of JS stack trace order)
  return frames.reverse();
}

export function extractRequestId(req?: Request): string {
  if (req) {
    const rawHeader = req.headers?.['x-vercel-id'] || req.headers?.['x-request-id'];
    const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    const cleaned = String(candidate || '')
      .trim()
      .replace(/[^a-zA-Z0-9._:-]/g, '')
      .slice(0, 96);
    if (cleaned) return cleaned;
  }
  return crypto.randomUUID();
}

export function parseSentryDsn(rawDsn?: string): ParsedSentryDsn | null {
  const trimmed = String(rawDsn || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const publicKey = parsed.username;
    const pathParts = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    const projectId = pathParts.pop();
    if (!publicKey || !projectId || !parsed.host) return null;
    const prefix = pathParts.length > 0 ? `/${pathParts.join('/')}` : '';
    return {
      storeUrl: `${parsed.protocol}//${parsed.host}${prefix}/api/${encodeURIComponent(projectId)}/store/`,
      publicKey,
      projectId,
    };
  } catch {
    return null;
  }
}

async function postSentryEvent(
  dsn: ParsedSentryDsn,
  eventPayload: Record<string, unknown>
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const resp = await Promise.race([
      fetch(dsn.storeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=meetready-server/${APP_VERSION}`,
        },
        body: JSON.stringify(eventPayload),
        signal: AbortSignal.timeout(SENTRY_FLUSH_TIMEOUT_MS),
      }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SENTRY_FLUSH_TIMEOUT_MS);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
    return Boolean(resp && resp.ok);
  } catch {
    // Never allow telemetry transport errors to destabilize request handling
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function logStructuredError(
  scope: string,
  errOrMessage: unknown,
  meta: StructuredLogMeta = {}
): Record<string, unknown> {
  const errName = errOrMessage instanceof Error ? errOrMessage.name : 'Error';
  const rawMessage =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : 'Unknown server error';
  const cleanStack =
    errOrMessage instanceof Error && errOrMessage.stack
      ? sanitizeTelemetryString(errOrMessage.stack, 1400)
      : undefined;

  const entry: Record<string, unknown> = {
    level: 'error',
    timestamp: new Date().toISOString(),
    release: getMeetReadyRelease(),
    scope: sanitizeTelemetryString(scope || 'server', 80),
    errorName: sanitizeTelemetryString(errName, 80),
    message: sanitizeTelemetryString(rawMessage, 400),
    ...(cleanStack ? { stack: cleanStack } : {}),
    ...sanitizeMeta(meta),
  };
  console.error(JSON.stringify(entry));
  return entry;
}

export function logStructuredWarning(
  scope: string,
  message: string,
  meta: StructuredLogMeta = {}
): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    level: 'warning',
    timestamp: new Date().toISOString(),
    release: getMeetReadyRelease(),
    scope: sanitizeTelemetryString(scope || 'server', 80),
    message: sanitizeTelemetryString(message, 400),
    ...sanitizeMeta(meta),
  };
  console.warn(JSON.stringify(entry));
  return entry;
}

export function logStructuredInfo(
  scope: string,
  message: string,
  meta: StructuredLogMeta = {}
): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    level: 'info',
    timestamp: new Date().toISOString(),
    release: getMeetReadyRelease(),
    scope: sanitizeTelemetryString(scope || 'server', 80),
    message: sanitizeTelemetryString(message, 400),
    ...sanitizeMeta(meta),
  };
  console.info(JSON.stringify(entry));
  return entry;
}

export function logStructuredRequest(info: StructuredRequestLog): Record<string, unknown> {
  const cleanPath = sanitizeTelemetryString(String(info.path || '/').split('?')[0], 180);
  const isError = info.statusCode >= 500;
  const entry: Record<string, unknown> = {
    level: isError ? 'error' : 'warning',
    timestamp: new Date().toISOString(),
    release: getMeetReadyRelease(),
    scope: 'http-request',
    requestId: sanitizeTelemetryString(info.requestId || '', 96),
    method: sanitizeTelemetryString(info.method || 'GET', 16),
    path: cleanPath,
    statusCode: info.statusCode,
    durationMs: Math.max(0, Math.round(info.durationMs)),
    slow: Boolean(info.slow || info.durationMs > SLOW_REQUEST_THRESHOLD_MS),
  };
  if (isError) {
    console.error(JSON.stringify(entry));
  } else {
    console.warn(JSON.stringify(entry));
  }
  return entry;
}

export function requestObservabilityMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const requestId = extractRequestId(req);
  (req as Request & { requestId?: string }).requestId = requestId;
  res.locals.requestId = requestId;
  if (!res.headersSent) {
    res.setHeader('X-Request-Id', requestId);
  }
  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    if (res.statusCode >= 500 || durationMs > SLOW_REQUEST_THRESHOLD_MS) {
      logStructuredRequest({
        requestId,
        method: req.method,
        path: req.path || req.url || '/',
        statusCode: res.statusCode,
        durationMs,
        slow: durationMs > SLOW_REQUEST_THRESHOLD_MS,
      });
    }
  });
  next();
}

export async function captureServerException(
  err: unknown,
  context: ServerObservabilityContext = {}
): Promise<void> {
  const errName = err instanceof Error ? err.name : 'Error';
  const errMsg = sanitizeTelemetryString(
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown server error'
  );
  const rawStack = err instanceof Error ? err.stack : undefined;
  const cleanStack = rawStack ? sanitizeTelemetryString(rawStack, 2000) : undefined;
  const stackFrames = parseStackFramesForSentry(rawStack);
  const cleanPath = context.path ? sanitizeTelemetryString(context.path.split('?')[0], 160) : undefined;
  const scope = sanitizeTelemetryString(context.scope || 'server', 80);
  const requestId = context.requestId ? sanitizeTelemetryString(context.requestId, 96) : undefined;
  const timestamp = new Date().toISOString();
  const release = getMeetReadyRelease();

  logStructuredError(scope, err, {
    ...(context.method ? { method: context.method } : {}),
    ...(cleanPath ? { path: cleanPath } : {}),
    ...(typeof context.statusCode === 'number' ? { statusCode: context.statusCode } : {}),
    ...(requestId ? { requestId } : {}),
  });

  const dsn = parseSentryDsn(process.env.SENTRY_DSN);
  if (!dsn) return;

  await postSentryEvent(dsn, {
    event_id: crypto.randomBytes(16).toString('hex'),
    timestamp,
    level: 'error',
    platform: 'node',
    release,
    server_name: 'meetready-api',
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    message: `${scope}: ${errMsg}`,
    tags: {
      scope,
      ...(context.method ? { method: context.method } : {}),
      ...(cleanPath ? { path: cleanPath } : {}),
      ...(typeof context.statusCode === 'number'
        ? { statusCode: String(context.statusCode) }
        : {}),
      ...(requestId ? { requestId } : {}),
    },
    ...(requestId || cleanStack
      ? {
          extra: {
            ...(requestId ? { requestId } : {}),
            ...(cleanStack ? { stack: cleanStack } : {}),
          },
        }
      : {}),
    exception: {
      values: [
        {
          type: errName,
          value: errMsg,
          ...(stackFrames.length > 0 ? { stacktrace: { frames: stackFrames } } : {}),
        },
      ],
    },
  });
}

export async function captureServerWarning(
  scope: string,
  message: string,
  context: Record<string, string | number | boolean> = {}
): Promise<void> {
  const cleanScope = sanitizeTelemetryString(scope, 80);
  const cleanMsg = sanitizeTelemetryString(message, 300);
  const timestamp = new Date().toISOString();
  const release = getMeetReadyRelease();

  logStructuredWarning(cleanScope, cleanMsg, context);

  const dsn = parseSentryDsn(process.env.SENTRY_DSN);
  if (!dsn) return;

  await postSentryEvent(dsn, {
    event_id: crypto.randomBytes(16).toString('hex'),
    timestamp,
    level: 'warning',
    platform: 'node',
    release,
    server_name: 'meetready-api',
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    message: `${cleanScope}: ${cleanMsg}`,
    tags: {
      scope: cleanScope,
      ...Object.fromEntries(
        Object.entries(context).map(([k, v]) => [k, sanitizeTelemetryString(String(v), 120)])
      ),
    },
  });
}

export async function captureClientErrorEvent(
  payload: ClientErrorPayload,
  context: ClientErrorContext = {}
): Promise<void> {
  const kind = payload.kind || 'error';
  const errName = sanitizeTelemetryString(payload.name || 'ClientError', 80);
  const errMsg = sanitizeTelemetryString(payload.message || 'Client runtime error', 400);
  const cleanStack = payload.stack ? sanitizeTelemetryString(payload.stack, 2000) : undefined;
  const cleanComponentStack = payload.componentStack
    ? sanitizeTelemetryString(payload.componentStack, 1200)
    : undefined;
  const cleanRoute = payload.route
    ? sanitizeTelemetryString(String(payload.route).split('?')[0], 160)
    : undefined;
  const requestId = context.requestId ? sanitizeTelemetryString(context.requestId, 96) : undefined;
  const cleanUa = context.userAgent ? sanitizeTelemetryString(context.userAgent, 180) : undefined;
  const release = payload.appVersion
    ? `meetready@${sanitizeTelemetryString(payload.appVersion, 32)}`
    : getMeetReadyRelease();
  const timestamp = new Date().toISOString();

  logStructuredError('client-browser-error', `${errName}: ${errMsg}`, {
    kind,
    ...(cleanRoute ? { route: cleanRoute } : {}),
    ...(requestId ? { requestId } : {}),
    ...(cleanUa ? { userAgent: cleanUa } : {}),
    ...(cleanStack ? { stack: cleanStack } : {}),
  });

  const dsn = parseSentryDsn(process.env.SENTRY_DSN);
  if (!dsn) return;

  const stackFrames = parseStackFramesForSentry(cleanStack);
  await postSentryEvent(dsn, {
    event_id: crypto.randomBytes(16).toString('hex'),
    timestamp,
    level: 'error',
    platform: 'javascript',
    release,
    server_name: 'meetready-web',
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    message: `client:${kind}: ${errMsg}`,
    tags: {
      scope: 'client-browser-error',
      kind,
      ...(cleanRoute ? { route: cleanRoute } : {}),
      ...(requestId ? { requestId } : {}),
    },
    extra: {
      ...(requestId ? { requestId } : {}),
      ...(cleanUa ? { userAgent: cleanUa } : {}),
      ...(cleanComponentStack ? { componentStack: cleanComponentStack } : {}),
      ...(cleanStack ? { stack: cleanStack } : {}),
    },
    exception: {
      values: [
        {
          type: errName,
          value: errMsg,
          ...(stackFrames.length > 0 ? { stacktrace: { frames: stackFrames } } : {}),
        },
      ],
    },
  });
}
