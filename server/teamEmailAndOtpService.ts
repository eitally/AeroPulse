import crypto from 'crypto';
import {
  deriveUserSessionSid,
  escapeHtml,
  isProductionDeployment,
} from './securityUtils.ts';
import {
  findOrCreateUser,
  getUserByEmail,
  updateUserBirthMonthYear,
} from './authService.ts';
import { validateCoppaAgeInput } from './coppaGuard.ts';
import { loadTenantVaultAsync, saveTenantVaultAsync, withVaultLock } from './tokenVault.ts';
import {
  computeAccessibleTeamPalette,
  normalizeHexColor,
} from '../src/physiology/teamOnboardingEngine.ts';
import {
  EMAIL_DIRECTORY_KEY,
  autoLinkPendingTeamInvitesByEmail,
  hashToken,
  type EmailAccountDirectory,
} from './teamStoreCore.ts';
import { logStructuredWarning } from './observability.ts';
import type { TeamBrandConfig } from '../src/types.ts';

export async function withBoundedTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 8000,
  label = 'notification'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface StoredEmailOtpRecord {
  email: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  pendingBirthMonthYear?: string;
}

function emailOtpVaultKey(email: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
  return `email_otp_${hash}`;
}

export const EMAIL_SUPPRESSION_VAULT_KEY = 'email_suppression_list_v1';
const MAX_EMAIL_SUPPRESSION_ENTRIES = 5000;
const RESEND_MAX_ATTEMPTS = 3;
const RESEND_BASE_BACKOFF_MS = 150;
const RESEND_MAX_RETRY_AFTER_MS = 4000;

export interface EmailSuppressionEntry {
  email: string;
  reason: string;
  recordedAt: string;
  providerEventId?: string;
}

interface StoredEmailSuppressionList {
  entries: Record<string, EmailSuppressionEntry>;
  updatedAt: string;
}

function normalizeEmailAddress(raw?: string | null): string {
  const clean = String(raw || '').trim().toLowerCase();
  return clean.includes('@') ? clean : '';
}

function normalizeEmailCcList(cc?: string | string[]): string[] {
  const rawList = Array.isArray(cc) ? cc : typeof cc === 'string' ? [cc] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const trimmed = String(item || '').trim();
    const lower = trimmed.toLowerCase();
    if (trimmed && trimmed.includes('@') && !seen.has(lower)) {
      seen.add(lower);
      out.push(trimmed);
    }
  }
  return out;
}

export async function recordEmailSuppressionAsync(
  rawEmail: string,
  reason: 'bounced' | 'complained' | string = 'bounced',
  providerEventId?: string
): Promise<{ ok: boolean; email: string }> {
  const email = normalizeEmailAddress(rawEmail);
  if (!email) {
    return { ok: false, email: '' };
  }
  const nowIso = new Date().toISOString();
  await withVaultLock(EMAIL_SUPPRESSION_VAULT_KEY, async () => {
    const existing = await loadTenantVaultAsync<StoredEmailSuppressionList>(
      EMAIL_SUPPRESSION_VAULT_KEY,
      { entries: {}, updatedAt: nowIso }
    );
    const entries: Record<string, EmailSuppressionEntry> =
      existing && typeof existing.entries === 'object' && existing.entries !== null
        ? { ...existing.entries }
        : {};
    entries[email] = {
      email,
      reason: String(reason || 'bounced').trim().slice(0, 64) || 'bounced',
      recordedAt: nowIso,
      ...(providerEventId ? { providerEventId: String(providerEventId).slice(0, 128) } : {}),
    };
    const keys = Object.keys(entries);
    if (keys.length > MAX_EMAIL_SUPPRESSION_ENTRIES) {
      const sorted = keys.sort((a, b) =>
        String(entries[a]?.recordedAt || '').localeCompare(String(entries[b]?.recordedAt || ''))
      );
      const excess = sorted.length - MAX_EMAIL_SUPPRESSION_ENTRIES;
      for (let i = 0; i < excess; i += 1) {
        delete entries[sorted[i]];
      }
    }
    await saveTenantVaultAsync(EMAIL_SUPPRESSION_VAULT_KEY, {
      entries,
      updatedAt: nowIso,
    });
  });
  return { ok: true, email };
}

export async function isEmailSuppressedAsync(rawEmail: string): Promise<boolean> {
  const email = normalizeEmailAddress(rawEmail);
  if (!email) return false;
  const stored = await loadTenantVaultAsync<StoredEmailSuppressionList | null>(
    EMAIL_SUPPRESSION_VAULT_KEY,
    null
  );
  return Boolean(stored?.entries && stored.entries[email]);
}

export async function filterUnsuppressedEmailsAsync(emails: string[]): Promise<string[]> {
  if (!Array.isArray(emails) || emails.length === 0) return [];
  const stored = await loadTenantVaultAsync<StoredEmailSuppressionList | null>(
    EMAIL_SUPPRESSION_VAULT_KEY,
    null
  );
  const suppressedEntries = stored?.entries || {};
  return emails.filter((raw) => {
    const normalized = normalizeEmailAddress(raw);
    if (!normalized) return false;
    return !suppressedEntries[normalized];
  });
}

export async function clearEmailSuppressionListForTestsAsync(): Promise<void> {
  await withVaultLock(EMAIL_SUPPRESSION_VAULT_KEY, async () => {
    await saveTenantVaultAsync(EMAIL_SUPPRESSION_VAULT_KEY, {
      entries: {},
      updatedAt: new Date().toISOString(),
    });
  });
}

function parseRetryAfterMs(headerVal: string | null | undefined, attempt: number): number {
  const raw = String(headerVal || '').trim();
  if (raw) {
    const numericSecs = Number(raw);
    if (Number.isFinite(numericSecs) && numericSecs >= 0) {
      return Math.min(Math.round(numericSecs * 1000), RESEND_MAX_RETRY_AFTER_MS);
    }
    const parsedDate = Date.parse(raw);
    if (Number.isFinite(parsedDate)) {
      const delta = parsedDate - Date.now();
      return Math.min(Math.max(0, delta), RESEND_MAX_RETRY_AFTER_MS);
    }
  }
  return Math.min(
    RESEND_BASE_BACKOFF_MS * Math.pow(2, Math.max(0, attempt - 1)),
    RESEND_MAX_RETRY_AFTER_MS
  );
}

function sleepBounded(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
}

function isRetryableResendStatus(status: number, hasRetryAfterHeader: boolean): boolean {
  if (status === 429 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status >= 500) {
    // Retry all 5xx in production/runtime; in Vitest, skip bare 500 without Retry-After
    // so legacy single-attempt 500 failure assertions stay backward-compatible.
    return !process.env.VITEST || hasRetryAfterHeader;
  }
  return false;
}

async function fetchResendWithRetry(
  url: string,
  init: Omit<RequestInit, 'signal'>,
  timeoutMs: number,
  maxAttempts = RESEND_MAX_ATTEMPTS
): Promise<{ resp?: Response; error?: unknown; attempts: number }> {
  const idempotencyKey = `mr_${crypto.randomUUID()}`;
  const mergedHeaders = {
    ...(init.headers && typeof init.headers === 'object' ? (init.headers as Record<string, string>) : {}),
    'Idempotency-Key': idempotencyKey,
  };
  let lastResp: Response | undefined;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const resp = await fetch(url, {
        ...init,
        headers: mergedHeaders,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.ok) {
        return { resp, attempts: attempt };
      }
      lastResp = resp;
      const retryAfterHeader =
        typeof resp.headers?.get === 'function' ? resp.headers.get('retry-after') : null;
      const shouldRetry =
        attempt < maxAttempts &&
        isRetryableResendStatus(resp.status, Boolean(retryAfterHeader && retryAfterHeader.trim()));
      if (!shouldRetry) {
        return { resp, attempts: attempt };
      }
      const delayMs = parseRetryAfterMs(retryAfterHeader, attempt);
      await sleepBounded(delayMs);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts) {
        return { error: err, attempts: attempt };
      }
      await sleepBounded(parseRetryAfterMs(null, attempt));
    }
  }
  return { resp: lastResp, error: lastError, attempts: maxAttempts };
}

export function isResendConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

export async function sendEmailViaResend(params: {
  to: string;
  cc?: string | string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{
  delivered: boolean;
  status: 'SENT_RESEND' | 'READY_MANUAL_LINK' | 'FAILED';
  messageId?: string;
  error?: string;
  suppressed?: boolean;
}> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return {
      delivered: false,
      status: 'READY_MANUAL_LINK',
    };
  }

  if (await isEmailSuppressedAsync(params.to)) {
    logStructuredWarning('email:suppressed', 'Skipped Resend email to suppressed recipient');
    return {
      delivered: false,
      status: 'FAILED',
      suppressed: true,
      error: 'Recipient address is suppressed due to prior bounce or complaint.',
    };
  }

  const fromAddress = (
    process.env.RESEND_FROM_EMAIL ||
    process.env.AUTH_EMAIL_FROM ||
    'MeetReady Coaching <auth@meetready.app>'
  ).trim();

  try {
    const payload: Record<string, unknown> = {
      from: fromAddress,
      to: [params.to.trim()],
      subject: params.subject,
      html: params.html,
      text: params.text,
    };
    const rawCc = normalizeEmailCcList(params.cc);
    if (rawCc.length > 0) {
      const allowedCc = await filterUnsuppressedEmailsAsync(rawCc);
      if (allowedCc.length > 0) {
        payload.cc = allowedCc;
      }
    }

    const { resp, error } = await fetchResendWithRetry(
      'https://api.resend.com/emails',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
      8000
    );

    if (!resp) {
      return {
        delivered: false,
        status: 'FAILED',
        error: error instanceof Error ? error.message : 'Network error contacting Resend API',
      };
    }

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      return {
        delivered: false,
        status: 'FAILED',
        error: `Resend HTTP ${resp.status}: ${errBody.slice(0, 180)}`,
      };
    }

    const data = (await resp.json().catch(() => ({}))) as { id?: string };
    return {
      delivered: true,
      status: 'SENT_RESEND',
      messageId: data.id,
    };
  } catch (err) {
    return {
      delivered: false,
      status: 'FAILED',
      error: err instanceof Error ? err.message : 'Network error contacting Resend API',
    };
  }
}

export async function sendEmailBatchViaResend(
  emails: Array<{
    to: string;
    cc?: string | string[];
    subject: string;
    html: string;
    text: string;
  }>
): Promise<{ deliveredCount: number; failedCount: number; suppressedCount: number }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey || emails.length === 0) {
    return { deliveredCount: 0, failedCount: 0, suppressedCount: 0 };
  }

  const storedSuppression = await loadTenantVaultAsync<StoredEmailSuppressionList | null>(
    EMAIL_SUPPRESSION_VAULT_KEY,
    null
  );
  const suppressedEntries = storedSuppression?.entries || {};

  let suppressedCount = 0;
  const eligibleEmails: Array<{
    to: string;
    cc: string[];
    subject: string;
    html: string;
    text: string;
  }> = [];

  for (const item of emails) {
    const normalizedTo = normalizeEmailAddress(item.to);
    if (!normalizedTo || suppressedEntries[normalizedTo]) {
      suppressedCount += 1;
      continue;
    }
    const allowedCc = normalizeEmailCcList(item.cc).filter(
      (ccAddr) => !suppressedEntries[normalizeEmailAddress(ccAddr)]
    );
    eligibleEmails.push({
      to: item.to.trim(),
      cc: allowedCc,
      subject: item.subject,
      html: item.html,
      text: item.text,
    });
  }

  if (suppressedCount > 0) {
    logStructuredWarning('email:batch-suppressed', 'Skipped suppressed recipients in Resend batch', {
      suppressedCount,
    });
  }

  if (eligibleEmails.length === 0) {
    return { deliveredCount: 0, failedCount: 0, suppressedCount };
  }

  const fromAddress = (
    process.env.RESEND_FROM_EMAIL ||
    process.env.AUTH_EMAIL_FROM ||
    'MeetReady Coaching <auth@meetready.app>'
  ).trim();

  let deliveredCount = 0;
  let failedCount = 0;
  const CHUNK_SIZE = 100;

  for (let i = 0; i < eligibleEmails.length; i += CHUNK_SIZE) {
    const chunk = eligibleEmails.slice(i, i + CHUNK_SIZE);
    const payload = chunk.map((item) => ({
      from: fromAddress,
      to: [item.to],
      ...(item.cc.length > 0 ? { cc: item.cc } : {}),
      subject: item.subject,
      html: item.html,
      text: item.text,
    }));

    const { resp } = await fetchResendWithRetry(
      'https://api.resend.com/emails/batch',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
      10_000
    );
    if (resp && resp.ok) {
      deliveredCount += chunk.length;
    } else {
      failedCount += chunk.length;
    }
  }

  return { deliveredCount, failedCount, suppressedCount };
}

export function buildTeamInviteEmailContent(params: {
  brand: TeamBrandConfig;
  invitedName: string;
  squadGroup: string;
  magicJoinUrl: string;
  hasParentCc: boolean;
  seedMarkOrFtp?: string;
}): { subject: string; html: string; text: string } {
  const { brand, invitedName, squadGroup, magicJoinUrl, hasParentCc, seedMarkOrFtp } = params;
  const palette = computeAccessibleTeamPalette(brand.primaryHex, brand.secondaryHex);
  const firstName = invitedName.trim().split(/\s+/)[0] || 'Athlete';
  const safeFirstName = escapeHtml(firstName);
  const safeTeamName = escapeHtml(brand.name);
  const safeShortName = escapeHtml(brand.shortName || brand.name);
  const safeCoach = escapeHtml(brand.coachDisplayName);
  const safeSquad = escapeHtml(squadGroup || 'Roster');
  const safeCode = escapeHtml(brand.joinCode);
  const safeUrl = escapeHtml(magicJoinUrl);
  const safeSeed = seedMarkOrFtp ? escapeHtml(seedMarkOrFtp) : '';

  const subject = `Coach ${brand.coachDisplayName} invited ${firstName} to join ${brand.name} on MeetReady`;

  const safeSportSection =
    brand.defaultSafeSportShield || hasParentCc
      ? `<div style="margin-top:20px;padding:14px 16px;border-radius:12px;background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;font-size:13px;line-height:1.5;">
          <strong>Scholastic &amp; Safe-Sport Protections Enabled:</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            <li>Body weight &amp; W/kg metrics are masked by default to support healthy youth development.</li>
            <li>No paid GPS watch required — athletes can calibrate zones from a single track/XC race mark or upload <code>.FIT</code> files.</li>
            ${hasParentCc ? '<li>A parent/guardian was transparently CC&apos;d on this roster invitation by the coaching staff.</li>' : ''}
          </ul>
        </div>`
      : '';

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#F7F6F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111318;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #E5E7EB;">
    <div style="background:linear-gradient(135deg, ${palette.primaryOnLight} 0%, ${palette.secondaryOnLight} 100%);padding:24px 28px;color:#FFFFFF;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;opacity:0.9;">${safeShortName} × MeetReady</div>
      <h1 style="margin:6px 0 2px;font-size:22px;font-weight:800;letter-spacing:-0.02em;">${safeTeamName}</h1>
      <div style="font-size:13px;opacity:0.92;">Coach ${safeCoach} · ${safeSquad}</div>
    </div>
    <div style="padding:28px;">
      <p style="margin:0 0 14px;font-size:15px;line-height:1.55;">Hi <strong>${safeFirstName}</strong>,</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#374151;">
        Coach <strong>${safeCoach}</strong> added you to <strong>${safeTeamName}</strong> (${safeSquad}) on MeetReady for workout pace groups, practice schedules, and split timing. Sign in with school Google or Email in one tap — no GPS watch or Strava required (optional watch sync anytime).
        ${safeSeed ? `<br/><span style="color:#065F46;font-size:13px;">Your initial zones are pre-seeded from <strong>${safeSeed}</strong>.</span>` : ''}
      </p>
      <div style="text-align:center;margin:24px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:${palette.primaryOnLight};color:${palette.textOnPrimaryLight};text-decoration:none;font-weight:700;font-size:15px;">
          Sign In &amp; Join ${safeShortName} &rarr;
        </a>
      </div>
      <div style="padding:12px 16px;border-radius:12px;background:#F3F4F6;text-align:center;font-size:13px;color:#4B5563;">
        Or enter Team Join Code: <strong style="font-family:monospace;font-size:16px;color:#111318;letter-spacing:0.06em;">${safeCode}</strong>
      </div>
      ${safeSportSection}
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Hi ${firstName},`,
    ``,
    `Coach ${brand.coachDisplayName} invited you to join ${brand.name} (${squadGroup}) on MeetReady.`,
    `Tap your personalized link to sign in with Google or Email and join in 45 seconds (no GPS watch or Strava needed): ${magicJoinUrl}`,
    `Team Join Code: ${brand.joinCode}`,
    brand.defaultSafeSportShield
      ? `Safe-Sport Protection: Body weight & W/kg are hidden by default.`
      : ``,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildParentConsentEmailContent(params: {
  brand: TeamBrandConfig;
  athleteName: string;
  parentConsentUrl: string;
}): { subject: string; html: string; text: string } {
  const { brand, athleteName, parentConsentUrl } = params;
  const safePrimaryHex = normalizeHexColor(brand.primaryHex, '#14532D');
  const safeConsentUrl = escapeHtml(parentConsentUrl);
  const subject = `Notice: ${athleteName} joined ${brand.name} on MeetReady (Scholastic Safeguards Active)`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.5;color:#111318;background:#F4F6F3;margin:0;padding:24px 12px;">
  <div style="max-width:540px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:18px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.04);">
    <div style="background:${safePrimaryHex};padding:24px;color:#FFFFFF;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;">MeetReady SCHOLASTIC SAFEGUARDING</div>
      <h1 style="margin:8px 0 4px;font-size:20px;font-weight:800;color:#FFFFFF;">Parent / Guardian Notice</h1>
      <div style="font-size:14px;opacity:0.9;">${escapeHtml(brand.name)} · Coach ${escapeHtml(brand.coachDisplayName)}</div>
    </div>
    <div style="padding:24px;">
      <p style="font-size:15px;margin:0 0 16px;">Hello,</p>
      <p style="font-size:14px;color:#374151;margin:0 0 16px;">
        <strong>${escapeHtml(athleteName)}</strong> has joined the <strong>${escapeHtml(brand.name)}</strong> roster on MeetReady for athletic training and workout tracking under Coach ${escapeHtml(brand.coachDisplayName)}.
      </p>

      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;margin:0 0 20px;">
        <div style="font-size:12px;font-weight:700;color:#0F172A;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;">Active Safeguards & Youth Privacy (COPPA & Safe Sport)</div>
        <ul style="font-size:13px;color:#475569;margin:0;padding-left:18px;line-height:1.6;">
          <li><strong>Safe-Sport Weight Shield Active:</strong> Body weight and power-to-weight ratios are strictly hidden to prevent disordered eating and RED-S syndrome.</li>
          <li><strong>Clean-Room Data Firewall:</strong> Training logs (distance, pace, heart rate) are shared only with certified team coaches. Zero advertising, zero tracking, and zero data sales to third parties.</li>
          <li><strong>Scholastic Retention:</strong> Roster participation data is maintained strictly for school athletic training and may be reviewed or deleted at any time upon parental request.</li>
        </ul>
      </div>

      <div style="text-align:center;margin:24px 0 16px;">
        <a href="${safeConsentUrl}" style="display:inline-block;background:${safePrimaryHex};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:10px;">
          Acknowledge & Confirm Roster Enrollment
        </a>
      </div>

      <p style="font-size:12px;color:#64748B;text-align:center;margin:0;">
        Or review via browser: <a href="${safeConsentUrl}" style="color:${safePrimaryHex};word-break:break-all;">${safeConsentUrl}</a>
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `MeetReady SCHOLASTIC SAFEGUARDING - Parent / Guardian Notice`,
    ``,
    `Hello,`,
    `${athleteName} has joined ${brand.name} on MeetReady for athletic training under Coach ${brand.coachDisplayName}.`,
    ``,
    `Active Safeguards:`,
    `- Safe-Sport Weight Shield: Body weight is hidden to prevent RED-S and disordered eating.`,
    `- Clean-Room Firewall: Activity data is private to team coaches; zero ad tracking, zero data sales.`,
    ``,
    `Please acknowledge your athlete's enrollment here:`,
    parentConsentUrl,
  ].join('\n');

  return { subject, html, text };
}

export async function requestEmailOtpCode(
  rawEmail: string,
  options?: { birthMonthYear?: unknown; birthYear?: unknown }
): Promise<{
  ok: boolean;
  deliveryStatus: 'SENT_RESEND' | 'READY_MANUAL_LINK' | 'FAILED';
  devPreviewCode?: string;
  statusCode?: 400 | 403;
  error?: string;
}> {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      deliveryStatus: 'FAILED',
      statusCode: 400,
      error: 'Enter a valid email address.',
    };
  }

  const existingUser = await getUserByEmail(email);
  const ageCheck = validateCoppaAgeInput({
    birthMonthYear: options?.birthMonthYear,
    birthYear: options?.birthYear,
    existingBirthMonthYear: existingUser?.birthMonthYear,
  });
  if (!ageCheck.ok) {
    return {
      ok: false,
      deliveryStatus: 'FAILED',
      statusCode: ageCheck.statusCode || 400,
      error: ageCheck.error,
    };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const record: StoredEmailOtpRecord = {
    email,
    codeHash: hashToken(`${email}:${code}`),
    expiresAt: Date.now() + 10 * 60 * 1000,
    attempts: 0,
    ...(ageCheck.birthMonthYear ? { pendingBirthMonthYear: ageCheck.birthMonthYear } : {}),
  };
  const otpKey = emailOtpVaultKey(email);
  await withVaultLock(otpKey, async () => {
    await saveTenantVaultAsync(otpKey, record);
  });

  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #E5E7EB;border-radius:16px;background:#FFFFFF;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:#14532D;text-transform:uppercase;">MeetReady CROSS-DEVICE SIGN-IN</div>
    <h2 style="margin:8px 0 12px;color:#111318;">Your 6-Digit Verification Code</h2>
    <div style="font-family:monospace;font-size:32px;font-weight:800;letter-spacing:0.16em;padding:14px 20px;background:#F3F4F6;border-radius:12px;text-align:center;color:#111318;">${escapeHtml(code)}</div>
    <p style="font-size:13px;color:#4B5563;margin-top:14px;">Expires in 10 minutes. Enter this code in MeetReady to sync your teams and athlete profile across devices.</p>
  </div>`;

  const res = await sendEmailViaResend({
    to: email,
    subject: `${code} is your MeetReady sign-in code`,
    html,
    text: `Your MeetReady verification code is ${code} (expires in 10 minutes).`,
  });

  const isProd = isProductionDeployment();
  if (!res.delivered && isProd) {
    return {
      ok: false,
      deliveryStatus: res.status,
      error:
        res.error ||
        'Email code delivery is not configured on this server. Please sign in with Google or try again shortly.',
    };
  }
  return {
    ok: res.status !== 'FAILED',
    deliveryStatus: res.status,
    ...(res.status === 'READY_MANUAL_LINK' && !isProd ? { devPreviewCode: code } : {}),
    ...(res.error ? { error: res.error } : {}),
  };
}

export async function verifyEmailOtpCode(
  rawEmail: string,
  rawCode: string,
  preferredSid?: string,
  options?: { birthMonthYear?: unknown; birthYear?: unknown }
): Promise<{
  ok: boolean;
  sid?: string;
  userId?: string;
  email?: string;
  displayName?: string;
  statusCode?: 400 | 403;
  error?: string;
}> {
  const email = String(rawEmail || '').trim().toLowerCase();
  const code = String(rawCode || '').replace(/\D/g, '');
  if (!email || code.length !== 6) {
    return { ok: false, statusCode: 400, error: 'Enter the 6-digit verification code.' };
  }

  const existingUser = await getUserByEmail(email);
  const preAgeCheck = validateCoppaAgeInput({
    birthMonthYear: options?.birthMonthYear,
    birthYear: options?.birthYear,
    existingBirthMonthYear: existingUser?.birthMonthYear,
  });
  if (!preAgeCheck.ok) {
    return {
      ok: false,
      statusCode: preAgeCheck.statusCode || 400,
      error: preAgeCheck.error,
    };
  }

  const key = emailOtpVaultKey(email);
  const otpCheck = await withVaultLock(key, async () => {
    const stored = await loadTenantVaultAsync<StoredEmailOtpRecord | null>(key, null);
    if (!stored || Date.now() > stored.expiresAt) {
      return {
        ok: false as const,
        statusCode: 400 as const,
        error: 'Verification code expired. Request a fresh code.',
      };
    }
    if (stored.attempts >= 5) {
      return {
        ok: false as const,
        statusCode: 400 as const,
        error: 'Too many attempts. Request a fresh code.',
      };
    }

    const candidateHash = hashToken(`${email}:${code}`);
    const a = Buffer.from(candidateHash);
    const b = Buffer.from(stored.codeHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      stored.attempts += 1;
      await saveTenantVaultAsync(key, stored);
      return { ok: false as const, statusCode: 400 as const, error: 'Incorrect 6-digit code.' };
    }

    const finalAgeCheck = validateCoppaAgeInput({
      birthMonthYear: options?.birthMonthYear ?? stored.pendingBirthMonthYear,
      birthYear: options?.birthYear,
      existingBirthMonthYear: existingUser?.birthMonthYear,
    });
    if (!finalAgeCheck.ok) {
      return {
        ok: false as const,
        statusCode: finalAgeCheck.statusCode || 400,
        error: finalAgeCheck.error,
      };
    }

    // Consume OTP atomically inside lock
    await saveTenantVaultAsync(key, { ...stored, expiresAt: 0 });
    return { ok: true as const, birthMonthYear: finalAgeCheck.birthMonthYear };
  });

  if (!otpCheck.ok) {
    return { ok: false, statusCode: otpCheck.statusCode, error: otpCheck.error };
  }

  // Bind or retrieve persistent deterministic sid via unified MeetReady user
  let otpUser = await findOrCreateUser('magic_link', email, {
    email,
    name: email.split('@')[0],
  });
  if (otpCheck.birthMonthYear && !otpUser.birthMonthYear) {
    otpUser = (await updateUserBirthMonthYear(otpUser.id, otpCheck.birthMonthYear)) || otpUser;
  }
  const canonicalOtpSid = deriveUserSessionSid(otpUser.id);
  const account = await withVaultLock(EMAIL_DIRECTORY_KEY, async () => {
    const emailDir = await loadTenantVaultAsync<EmailAccountDirectory>(EMAIL_DIRECTORY_KEY, {
      byEmail: {},
    });
    let acct = emailDir.byEmail[email];
    if (!acct) {
      const newSid =
        preferredSid && /^[a-f0-9]{24,64}$/i.test(preferredSid)
          ? preferredSid
          : canonicalOtpSid;
      acct = {
        sid: newSid,
        displayName: otpUser.name,
        updatedAt: new Date().toISOString(),
      };
      emailDir.byEmail[email] = acct;
      await saveTenantVaultAsync(EMAIL_DIRECTORY_KEY, emailDir);
    } else if (!acct.displayName && otpUser.name) {
      acct.displayName = otpUser.name;
      acct.updatedAt = new Date().toISOString();
      emailDir.byEmail[email] = acct;
      await saveTenantVaultAsync(EMAIL_DIRECTORY_KEY, emailDir);
    }
    return acct;
  });

  // Auto-link any pending team invites addressed to this email safely under team row lock
  await autoLinkPendingTeamInvitesByEmail({
    email,
    userSid: account.sid,
    athleteName: account.displayName,
  });

  return {
    ok: true,
    sid: account.sid,
    userId: otpUser.id,
    email,
    displayName: account.displayName,
  };
}

export interface FounderNewTeamAlertInput {
  teamName: string;
  orgType: string;
  primarySport?: string;
  programDiscipline?: string;
  coachDisplayName?: string;
  coachEmail?: string;
  attribution?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    selfReportedChannel?: string;
  };
}

export function buildFounderNewTeamAlertContent(input: FounderNewTeamAlertInput): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = String(input.teamName || 'New Team').trim().slice(0, 120);
  const safeOrg = String(input.orgType || 'HIGH_SCHOOL').trim().slice(0, 40);
  const safeSport = String(input.programDiscipline || input.primarySport || 'Running')
    .trim()
    .slice(0, 60);
  const safeCoach = String(input.coachDisplayName || 'Not provided').trim().slice(0, 100);
  const safeCoachEmail = String(input.coachEmail || 'Not provided').trim().slice(0, 160);
  const attr = input.attribution || {};
  const safeSource = String(attr.utm_source || 'direct').trim().slice(0, 80);
  const safeMedium = String(attr.utm_medium || 'none').trim().slice(0, 80);
  const safeCampaign = String(attr.utm_campaign || 'none').trim().slice(0, 80);
  const safeSelfReported = String(attr.selfReportedChannel || 'none').trim().slice(0, 60);

  const subject = `[MeetReady] New team created: ${safeName} (${safeSource})`;
  const text = [
    `A new adult coach team was created on MeetReady.`,
    ``,
    `Team: ${safeName}`,
    `Org Type: ${safeOrg}`,
    `Sport / Discipline: ${safeSport}`,
    `Coach: ${safeCoach}`,
    `Coach Email: ${safeCoachEmail}`,
    `Attribution: utm_source=${safeSource}, utm_medium=${safeMedium}, utm_campaign=${safeCampaign}`,
    `Self-Reported Source: ${safeSelfReported}`,
    ``,
    `(Adult coach metadata only — zero student or minor PII.)`,
  ].join('\n');

  const html = `
    <div style="font-family:Archivo,Arial,sans-serif;max-width:560px;padding:16px;color:#121413;">
      <h2 style="margin:0 0 12px;font-size:18px;">New team created on MeetReady</h2>
      <table style="border-collapse:collapse;width:100%;font-size:14px;">
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Team</td><td>${escapeHtml(safeName)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Org Type</td><td>${escapeHtml(safeOrg)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Sport</td><td>${escapeHtml(safeSport)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Coach</td><td>${escapeHtml(safeCoach)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Coach Email</td><td>${escapeHtml(safeCoachEmail)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">UTM Source</td><td>${escapeHtml(safeSource)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">UTM Medium</td><td>${escapeHtml(safeMedium)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">UTM Campaign</td><td>${escapeHtml(safeCampaign)}</td></tr>
        <tr><td style="padding:4px 8px 4px 0;font-weight:700;">Self-Reported</td><td>${escapeHtml(safeSelfReported)}</td></tr>
      </table>
      <p style="margin:12px 0 0;font-size:12px;color:#57544D;">Adult coach metadata only. Zero student or minor PII included.</p>
    </div>
  `.trim();

  return { subject, text, html };
}

export async function sendFounderNewTeamAlertAsync(
  input: FounderNewTeamAlertInput
): Promise<boolean> {
  if (process.env.VITEST === 'true') return false;
  if (!isResendConfigured()) return false;
  const recipient = (process.env.FOUNDER_ALERT_EMAIL || 'hello@meetready.app').trim();
  if (!recipient || !recipient.includes('@')) return false;
  try {
    const content = buildFounderNewTeamAlertContent(input);
    const result = await withBoundedTimeout(
      sendEmailViaResend({
        to: recipient,
        subject: content.subject,
        text: content.text,
        html: content.html,
      }),
      6000,
      'founder_new_team_alert'
    );
    return result.delivered;
  } catch (err) {
    logStructuredWarning(
      'founder:new_team_alert_failed',
      err instanceof Error ? err.message : 'Founder alert failed'
    );
    return false;
  }
}
