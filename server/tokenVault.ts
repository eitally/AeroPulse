import { AsyncLocalStorage } from 'async_hooks';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import pg from 'pg';
import { isProductionDeployment } from './securityUtils.ts';

const { Pool } = pg;

const VAULT_FILE_PREFIX = '/tmp/thresh-vault-';
const VAULT_ENVELOPE_PREFIX = 'v1.';

let derivedEnvKeyCache: { raw: string; key: Buffer } | null = null;
let derivedFallbackKeyCache: Buffer | null = null;
let warnedMissingVaultKey = false;
let warnedVaultKeyFallbackSource: string | null = null;

export type VaultKeySourceName =
  | 'TOKEN_VAULT_KEY'
  | 'OAUTH_ENCRYPTION_KEY'
  | 'SESSION_SECRET'
  | 'STRAVA_CLIENT_SECRET'
  | 'CRON_SECRET'
  | 'LOCAL_FALLBACK'
  | 'MISSING';

function resolveVaultKeyCandidate(): {
  source: VaultKeySourceName;
  secret: string;
  isDedicated: boolean;
} {
  const dedicatedCandidates: Array<
    readonly ['TOKEN_VAULT_KEY' | 'OAUTH_ENCRYPTION_KEY', string | undefined]
  > = [
    ['TOKEN_VAULT_KEY', process.env.TOKEN_VAULT_KEY],
    ['OAUTH_ENCRYPTION_KEY', process.env.OAUTH_ENCRYPTION_KEY],
  ];
  for (const [name, raw] of dedicatedCandidates) {
    const trimmed = (raw || '').trim();
    if (trimmed.length >= 16) {
      return { source: name, secret: trimmed, isDedicated: true };
    }
  }
  const fallbackCandidates: Array<
    readonly ['SESSION_SECRET' | 'STRAVA_CLIENT_SECRET' | 'CRON_SECRET', string | undefined]
  > = [
    ['SESSION_SECRET', process.env.SESSION_SECRET],
    ['STRAVA_CLIENT_SECRET', process.env.STRAVA_CLIENT_SECRET],
    ['CRON_SECRET', process.env.CRON_SECRET],
  ];
  for (const [name, raw] of fallbackCandidates) {
    const trimmed = (raw || '').trim();
    if (trimmed.length >= 16) {
      return { source: name, secret: trimmed, isDedicated: false };
    }
  }
  return {
    source: isProductionDeployment() && !process.env.VITEST ? 'MISSING' : 'LOCAL_FALLBACK',
    secret: '',
    isDedicated: false,
  };
}

export function getVaultKeySourceStatus(): {
  source: VaultKeySourceName;
  isDedicated: boolean;
} {
  const { source, isDedicated } = resolveVaultKeyCandidate();
  return { source, isDedicated };
}

export function resetVaultKeyWarningForTesting(): void {
  warnedVaultKeyFallbackSource = null;
  warnedMissingVaultKey = false;
  derivedEnvKeyCache = null;
}

/**
 * Emits non-secret fallback diagnostics outside test runs without ever logging
 * tokens, keys, PII, or serialized payloads.
 */
export function warnServerFallback(scope: string, err: unknown): void {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    return;
  }
  const msg = err instanceof Error ? err.message : 'unknown error';
  console.warn(`[thresh:${scope}] ${msg}`);
}

function getVaultEncryptionKey(): Buffer {
  const candidate = resolveVaultKeyCandidate();

  if (candidate.secret.length >= 16) {
    if (
      !candidate.isDedicated &&
      isProductionDeployment() &&
      warnedVaultKeyFallbackSource !== candidate.source
    ) {
      warnedVaultKeyFallbackSource = candidate.source;
      console.error(
        JSON.stringify({
          level: 'CRITICAL',
          scope: 'MeetReady Security',
          code: 'VAULT_KEY_FALLBACK',
          fallbackEnvVar: candidate.source,
          message:
            'Dedicated TOKEN_VAULT_KEY (or OAUTH_ENCRYPTION_KEY) is not set in production; falling back to secondary secret. Configure a dedicated 64-hex-char TOKEN_VAULT_KEY in Vercel immediately.',
        })
      );
    }
    if (derivedEnvKeyCache && derivedEnvKeyCache.raw === candidate.secret) {
      return derivedEnvKeyCache.key;
    }
    const key = /^[0-9a-fA-F]{64}$/.test(candidate.secret)
      ? Buffer.from(candidate.secret, 'hex')
      : crypto.scryptSync(candidate.secret, 'thresh-vault-v1-salt', 32);
    derivedEnvKeyCache = { raw: candidate.secret, key };
    return key;
  }

  if (isProductionDeployment() && !process.env.VITEST) {
    throw new Error(
      '[MeetReady Security] TOKEN_VAULT_KEY or SESSION_SECRET must be configured in production.'
    );
  }

  if (derivedFallbackKeyCache) return derivedFallbackKeyCache;

  if (process.env.NODE_ENV === 'production' && !warnedMissingVaultKey) {
    warnedMissingVaultKey = true;
    console.warn(
      '[MeetReady Security] TOKEN_VAULT_KEY / SESSION_SECRET not set in production; deriving fallback vault key.'
    );
  }

  const fallbackSeed = `thresh-local-vault:${os.hostname()}:${os.userInfo().username}`;
  derivedFallbackKeyCache = crypto.scryptSync(fallbackSeed, 'thresh-dev-vault-salt', 32);
  return derivedFallbackKeyCache;
}

export function sanitizeTenantId(rawTenantId: string): string {
  const cleaned = String(rawTenantId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (!cleaned) {
    throw new Error('Invalid empty tenant identifier for token vault.');
  }
  return cleaned;
}

/**
 * Encrypts a JSON-serializable object with AES-256-GCM (12-byte random IV + 16-byte auth tag).
 */
export function encryptJsonForVault(payload: unknown): string {
  const key = getVaultEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VAULT_ENVELOPE_PREFIX}${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts and authenticates an AES-256-GCM vault envelope. Returns null if tampered or invalid.
 */
export function decryptJsonFromVault<T>(envelope: string): T | null {
  try {
    if (!envelope || typeof envelope !== 'string' || !envelope.startsWith(VAULT_ENVELOPE_PREFIX)) {
      return null;
    }
    const body = envelope.slice(VAULT_ENVELOPE_PREFIX.length);
    const parts = body.split('.');
    if (parts.length !== 3) return null;

    const iv = Buffer.from(parts[0], 'base64url');
    const authTag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    if (iv.length !== 12 || authTag.length !== 16) return null;

    const key = getVaultEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Optional Cloud Postgres Pool (Neon / Supabase / Vercel Postgres)
// ----------------------------------------------------------------------------
let pgPool: pg.Pool | null = null;
let pgPoolUrl: string | null = null;
let testPgPoolOverride: pg.Pool | null = null;
let pgSchemaInitialized = false;
let pgSchemaPromise: Promise<void> | null = null;
interface PgTxState {
  client: pg.PoolClient;
  pendingVaultWrites: Map<string, { data: unknown; envelope: string }>;
  pendingVaultDeletes: Set<string>;
  touchedKeys: Set<string>;
}

const pgTxContext = new AsyncLocalStorage<PgTxState>();

function getActivePgTxState(): PgTxState | undefined {
  return pgTxContext.getStore();
}

function getActivePgTxClient(): pg.PoolClient | undefined {
  return pgTxContext.getStore()?.client;
}

export function setPostgresPoolForTesting(pool: pg.Pool | null): void {
  testPgPoolOverride = pool;
  pgSchemaInitialized = false;
  pgSchemaPromise = null;
}

export function getVaultStorageBackend(): 'POSTGRES' | 'ENCRYPTED_FILE' {
  return process.env.DATABASE_URL?.trim() || testPgPoolOverride ? 'POSTGRES' : 'ENCRYPTED_FILE';
}

export function buildPostgresSslConfig(
  dbUrl: string,
  env: NodeJS.ProcessEnv = process.env
): { rejectUnauthorized: boolean } | undefined {
  const clean = String(dbUrl || '').trim().toLowerCase();
  if (!clean || clean.includes('localhost') || clean.includes('127.0.0.1')) {
    return undefined;
  }
  return {
    rejectUnauthorized: env.PG_SSL_ALLOW_SELF_SIGNED === 'true' ? false : true,
  };
}

export const POSTGRES_POOL_CONFIG_DEFAULTS = {
  max: 5,
  idleTimeoutMillis: 15_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 15_000,
  query_timeout: 15_000,
} as const;

export const REQUIRED_POSTGRES_TABLES = [
  'thresh_tenant_vault',
  'thresh_teams',
  'thresh_team_members',
  'thresh_team_guardian_emails',
  'thresh_audit_log',
  'thresh_rate_limits',
  'thresh_funnel_events',
  'thresh_stripe_events',
  'thresh_team_events',
  'thresh_team_event_rsvps',
  'thresh_team_messages',
] as const;

export async function closePostgresPoolAsync(): Promise<void> {
  if (pgPool) {
    const active = pgPool;
    pgPool = null;
    pgPoolUrl = null;
    pgSchemaInitialized = false;
    pgSchemaPromise = null;
    await active.end().catch(() => undefined);
  }
}

function getPostgresPool(): pg.Pool | null {
  if (testPgPoolOverride) return testPgPoolOverride;
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) return null;
  if (pgPool && pgPoolUrl !== dbUrl) {
    const oldPool = pgPool;
    pgPool = null;
    pgPoolUrl = null;
    pgSchemaInitialized = false;
    pgSchemaPromise = null;
    void oldPool.end().catch(() => undefined);
  }
  if (!pgPool) {
    pgPoolUrl = dbUrl;
    pgPool = new Pool({
      connectionString: dbUrl,
      ...POSTGRES_POOL_CONFIG_DEFAULTS,
      ssl: buildPostgresSslConfig(dbUrl),
    });
    pgPool.on('error', (err: Error) => {
      warnServerFallback('vault:pg-pool-error', err);
    });
  }
  return pgPool;
}

async function ensurePostgresVaultSchema(pool: pg.Pool): Promise<void> {
  if (pgSchemaInitialized) return;
  if (!pgSchemaPromise) {
    pgSchemaPromise = (async () => {
      // Fast read-only schema existence check avoids DDL catalog lock storms on warm DB cold starts.
      const checkRes = await pool.query<{ existing_count: number | string }>(
        `SELECT COUNT(*)::int AS existing_count
         FROM unnest($1::text[]) AS tbl(name)
         WHERE COALESCE(to_regclass('public.' || tbl.name), to_regclass(tbl.name)) IS NOT NULL`,
        [REQUIRED_POSTGRES_TABLES]
      );
      const existingCount = Number(checkRes?.rows?.[0]?.existing_count ?? 0);
      if (existingCount >= REQUIRED_POSTGRES_TABLES.length) {
        pgSchemaInitialized = true;
        return;
      }

      // Serialize first-time schema bootstrap with a transaction-scoped advisory lock inside an atomic
      // DO block so concurrent Vercel cold starts never collide with 23505 (pg_type_typname_nsp_index).
      await pool.query(`
        DO $$
        BEGIN
          SET LOCAL lock_timeout = '10000ms';
          PERFORM pg_advisory_xact_lock(hashtext('meetready_schema_bootstrap_v1'));
          CREATE TABLE IF NOT EXISTS thresh_tenant_vault (
            tenant_id TEXT PRIMARY KEY,
            encrypted_envelope TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS thresh_teams (
            team_id TEXT PRIMARY KEY,
            slug TEXT,
            join_code TEXT,
            org_type TEXT,
            encrypted_doc TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_teams_slug
            ON thresh_teams (slug);
          CREATE INDEX IF NOT EXISTS idx_thresh_teams_join_code
            ON thresh_teams (join_code);
          CREATE TABLE IF NOT EXISTS thresh_team_members (
            team_id TEXT NOT NULL,
            membership_id TEXT NOT NULL,
            user_sid TEXT,
            invited_email TEXT,
            role TEXT NOT NULL,
            status TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (team_id, membership_id)
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_team_members_sid
            ON thresh_team_members (user_sid);
          CREATE INDEX IF NOT EXISTS idx_thresh_team_members_email
            ON thresh_team_members (invited_email);
          CREATE TABLE IF NOT EXISTS thresh_team_guardian_emails (
            team_id TEXT NOT NULL,
            membership_id TEXT NOT NULL,
            guardian_email TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (team_id, membership_id, guardian_email)
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_team_guardian_emails_email
            ON thresh_team_guardian_emails (guardian_email);
          CREATE TABLE IF NOT EXISTS thresh_audit_log (
            id BIGSERIAL PRIMARY KEY,
            event_id TEXT UNIQUE NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            team_id TEXT,
            actor_sid TEXT,
            action TEXT NOT NULL,
            target_id TEXT,
            metadata_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_audit_log_team_created
            ON thresh_audit_log (team_id, created_at DESC);
          CREATE TABLE IF NOT EXISTS thresh_rate_limits (
            rate_key TEXT PRIMARY KEY,
            window_start BIGINT NOT NULL,
            request_count INTEGER NOT NULL,
            expires_at BIGINT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_rate_limits_expires
            ON thresh_rate_limits (expires_at);
          CREATE TABLE IF NOT EXISTS thresh_funnel_events (
            id BIGSERIAL PRIMARY KEY,
            event_name TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            utm_source TEXT,
            utm_medium TEXT,
            utm_campaign TEXT,
            utm_content TEXT,
            src TEXT,
            referrer_host TEXT,
            landing_path TEXT,
            role TEXT,
            tier TEXT
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_funnel_events_created
            ON thresh_funnel_events (created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_thresh_funnel_events_name_created
            ON thresh_funnel_events (event_name, created_at DESC);
          CREATE TABLE IF NOT EXISTS thresh_stripe_events (
            event_id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            team_id TEXT,
            customer_id TEXT,
            subscription_id TEXT,
            status TEXT NOT NULL DEFAULT 'PROCESSED',
            processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_stripe_events_customer
            ON thresh_stripe_events (customer_id);
          CREATE INDEX IF NOT EXISTS idx_thresh_stripe_events_subscription
            ON thresh_stripe_events (subscription_id);
          CREATE TABLE IF NOT EXISTS thresh_team_events (
            team_id TEXT NOT NULL,
            event_id TEXT NOT NULL,
            date_iso TEXT NOT NULL,
            event_type TEXT NOT NULL,
            encrypted_payload TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (team_id, event_id)
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_team_events_team_date
            ON thresh_team_events (team_id, date_iso);
          CREATE TABLE IF NOT EXISTS thresh_team_event_rsvps (
            team_id TEXT NOT NULL,
            event_id TEXT NOT NULL,
            membership_id TEXT NOT NULL,
            status TEXT NOT NULL,
            travel_mode TEXT,
            note TEXT,
            updated_by_role TEXT NOT NULL,
            updated_by_sid TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (team_id, event_id, membership_id)
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_team_event_rsvps_event
            ON thresh_team_event_rsvps (team_id, event_id);
          CREATE TABLE IF NOT EXISTS thresh_team_messages (
            team_id TEXT NOT NULL,
            message_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            event_id TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            encrypted_payload TEXT NOT NULL,
            PRIMARY KEY (team_id, message_id)
          );
          CREATE INDEX IF NOT EXISTS idx_thresh_team_messages_channel_created
            ON thresh_team_messages (team_id, channel_id, created_at DESC);
        END $$;
      `);
      pgSchemaInitialized = true;
    })().catch((err) => {
      pgSchemaPromise = null;
      throw err;
    });
  }
  await pgSchemaPromise;
}

export async function findTeamIdsByInvitedEmailPostgresAsync(
  email: string
): Promise<string[] | null> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return [];
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const res = await runner.query<{ team_id: string }>(
      `SELECT DISTINCT team_id
       FROM thresh_team_members
       WHERE invited_email = $1
         AND status IN ('INVITED', 'OPENED')
       UNION
       SELECT DISTINCT team_id
       FROM thresh_team_guardian_emails
       WHERE guardian_email = $1`,
      [cleanEmail]
    );
    return res.rows.map((r) => r.team_id);
  } catch (err: unknown) {
    warnServerFallback('vault:find-teams-by-email', err);
    return null;
  }
}

export async function findTeamIdsForUserPostgresAsync(
  userSid?: string | string[] | null,
  email?: string | null
): Promise<string[] | null> {
  const sids = Array.from(
    new Set(
      (Array.isArray(userSid) ? userSid : userSid ? [userSid] : [])
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  );
  const cleanEmail = String(email || '').trim().toLowerCase();
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  if (sids.length === 0 && !cleanEmail) return [];

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    let res: pg.QueryResult<{ team_id: string }>;
    if (sids.length > 0 && cleanEmail) {
      res = await runner.query<{ team_id: string }>(
        `SELECT team_id FROM thresh_team_members WHERE user_sid = ANY($1::text[])
         UNION
         SELECT team_id FROM thresh_team_members WHERE invited_email = $2`,
        [sids, cleanEmail]
      );
    } else if (sids.length > 0) {
      res = await runner.query<{ team_id: string }>(
        `SELECT DISTINCT team_id FROM thresh_team_members WHERE user_sid = ANY($1::text[])`,
        [sids]
      );
    } else {
      res = await runner.query<{ team_id: string }>(
        `SELECT DISTINCT team_id FROM thresh_team_members WHERE invited_email = $1`,
        [cleanEmail]
      );
    }
    return res.rows.map((r) => r.team_id);
  } catch (err: unknown) {
    warnServerFallback('vault:find-teams-for-user', err);
    return null;
  }
}

export async function checkPostgresHealthAsync(
  timeoutMs = 2000
): Promise<{ configured: boolean; healthy: boolean | null; latencyMs: number | null }> {
  const pool = getPostgresPool();
  if (!pool) {
    return { configured: false, healthy: null, latencyMs: null };
  }
  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Postgres health check timed out')), timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
    return { configured: true, healthy: true, latencyMs: Math.max(0, Date.now() - startedAt) };
  } catch (err: unknown) {
    warnServerFallback('vault:health-check', err);
    return { configured: true, healthy: false, latencyMs: Math.max(0, Date.now() - startedAt) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// In-memory decrypted hot cache per tenant (keeps sync reads fast while persisting encrypted to disk + Postgres)
const MAX_MEMORY_VAULT_ENTRIES = 500;
const MEMORY_VAULT_TTL_MS = 5 * 60 * 1000;
const memoryVaultCache = new Map<string, { value: unknown; updatedAtMs: number }>();

function setBoundedMemoryVaultEntry(safeId: string, value: unknown): void {
  const now = Date.now();
  if (memoryVaultCache.has(safeId)) {
    memoryVaultCache.delete(safeId);
  } else if (memoryVaultCache.size >= MAX_MEMORY_VAULT_ENTRIES) {
    for (const [k, entry] of memoryVaultCache.entries()) {
      if (now - entry.updatedAtMs >= MEMORY_VAULT_TTL_MS) {
        memoryVaultCache.delete(k);
      }
    }
    while (memoryVaultCache.size >= MAX_MEMORY_VAULT_ENTRIES) {
      const oldestKey = memoryVaultCache.keys().next().value;
      if (oldestKey === undefined) break;
      memoryVaultCache.delete(oldestKey);
    }
  }
  memoryVaultCache.set(safeId, { value, updatedAtMs: now });
}

function getEncryptedVaultFilePath(tenantId: string): string {
  return `${VAULT_FILE_PREFIX}${sanitizeTenantId(tenantId)}.enc`;
}

/**
 * Synchronous read from hot cache or encrypted local `/tmp/thresh-vault-<tenantId>.enc` file.
 * If Postgres is configured, `hydrateTenantVaultFromCloud` warms the cache at request start.
 */
export function loadTenantVaultSync<T>(tenantId: string, fallback: T): T {
  const safeId = sanitizeTenantId(tenantId);
  const cached = memoryVaultCache.get(safeId);
  if (cached && Date.now() - cached.updatedAtMs < MEMORY_VAULT_TTL_MS) {
    // Refresh LRU order on hot read
    memoryVaultCache.delete(safeId);
    memoryVaultCache.set(safeId, cached);
    return structuredClone(cached.value) as T;
  }
  if (cached) {
    memoryVaultCache.delete(safeId);
  }

  try {
    const encPath = getEncryptedVaultFilePath(safeId);
    if (fs.existsSync(encPath)) {
      const envelope = fs.readFileSync(encPath, 'utf8').trim();
      const decrypted = decryptJsonFromVault<T>(envelope);
      if (decrypted !== null) {
        setBoundedMemoryVaultEntry(safeId, decrypted);
        return structuredClone(decrypted);
      }
    }
  } catch {
    // ignore read error
  }
  return structuredClone(fallback);
}

/**
 * Encrypts tenant credentials/state with AES-256-GCM, writes atomically (`0o600`) to disk,
 * and replicates asynchronously to Postgres when `DATABASE_URL` is configured.
 */
export function saveTenantVaultSync<T>(tenantId: string, data: T): void {
  const safeId = sanitizeTenantId(tenantId);
  setBoundedMemoryVaultEntry(safeId, structuredClone(data));
  const envelope = encryptJsonForVault(data);

  try {
    const encPath = getEncryptedVaultFilePath(safeId);
    fs.writeFileSync(encPath, envelope, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // ignore ephemeral FS write errors
  }

  const pool = getPostgresPool();
  if (pool) {
    void (async () => {
      try {
        await ensurePostgresVaultSchema(pool);
        await pool.query(
          `INSERT INTO thresh_tenant_vault (tenant_id, encrypted_envelope, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (tenant_id)
           DO UPDATE SET encrypted_envelope = EXCLUDED.encrypted_envelope, updated_at = NOW();`,
          [safeId, envelope]
        );
      } catch (err: unknown) {
        warnServerFallback('vault:bg-postgres-upsert', err);
      }
    })();
  }
}

function flushPgTxCacheState(txState: PgTxState): void {
  for (const safeId of txState.pendingVaultDeletes) {
    memoryVaultCache.delete(safeId);
    try {
      const encPath = getEncryptedVaultFilePath(safeId);
      if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
    } catch {
      // ignore ephemeral FS unlink failure
    }
  }
  for (const [safeId, pending] of txState.pendingVaultWrites.entries()) {
    setBoundedMemoryVaultEntry(safeId, structuredClone(pending.data));
    try {
      const encPath = getEncryptedVaultFilePath(safeId);
      fs.writeFileSync(encPath, pending.envelope, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // ignore ephemeral FS write errors
    }
  }
}

function invalidatePgTxTouchedKeys(txState: PgTxState): void {
  for (const safeId of txState.touchedKeys) {
    memoryVaultCache.delete(safeId);
    try {
      const encPath = getEncryptedVaultFilePath(safeId);
      if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
    } catch {
      // ignore ephemeral FS unlink failure
    }
  }
}

/**
 * Async cloud-first read: queries Postgres `thresh_tenant_vault` when `DATABASE_URL` is set,
 * falling back to the encrypted local vault file.
 */
export async function loadTenantVaultAsync<T>(tenantId: string, fallback: T): Promise<T> {
  const safeId = sanitizeTenantId(tenantId);
  const txState = getActivePgTxState();
  const txClient = txState?.client;
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      const result = await queryRunner.query<{ encrypted_envelope: string }>(
        'SELECT encrypted_envelope FROM thresh_tenant_vault WHERE tenant_id = $1 LIMIT 1',
        [safeId]
      );
      if (result.rows.length > 0) {
        const decrypted = decryptJsonFromVault<T>(result.rows[0].encrypted_envelope);
        if (decrypted !== null) {
          if (!txState) {
            setBoundedMemoryVaultEntry(safeId, decrypted);
            try {
              fs.writeFileSync(getEncryptedVaultFilePath(safeId), result.rows[0].encrypted_envelope, {
                encoding: 'utf8',
                mode: 0o600,
              });
            } catch {
              // ignore ephemeral FS cache mirror failure
            }
          }
          return structuredClone(decrypted);
        }
      }
      if (!txState) {
        // Confirmed Postgres miss (rows.length === 0) or undecryptable row:
        // purge memory cache + /tmp file so deleted rows are never resurrected.
        memoryVaultCache.delete(safeId);
        try {
          const encPath = getEncryptedVaultFilePath(safeId);
          if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
        } catch {
          // ignore ephemeral FS unlink failure
        }
      }
      return structuredClone(fallback);
    } catch (err: unknown) {
      if (txClient) {
        throw err;
      }
      warnServerFallback('vault:postgres-read-fallback', err);
    }
  }
  return loadTenantVaultSync(safeId, fallback);
}

/**
 * Batch cloud-first read across multiple tenant keys in a single Postgres `ANY($1)` query.
 */
export async function loadTenantVaultsBatchAsync<T>(
  tenantIds: string[]
): Promise<Map<string, T>> {
  const uniqueSafeIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of tenantIds || []) {
    if (!rawId) continue;
    try {
      const safeId = sanitizeTenantId(rawId);
      if (!seen.has(safeId)) {
        seen.add(safeId);
        uniqueSafeIds.push(safeId);
      }
    } catch {
      // skip invalid empty tenant id
    }
  }
  const results = new Map<string, T>();
  if (uniqueSafeIds.length === 0) return results;

  const txState = getActivePgTxState();
  const txClient = txState?.client;
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      const res = await queryRunner.query<{ tenant_id: string; encrypted_envelope: string }>(
        'SELECT tenant_id, encrypted_envelope FROM thresh_tenant_vault WHERE tenant_id = ANY($1::text[])',
        [uniqueSafeIds]
      );
      for (const row of res.rows) {
        const decrypted = decryptJsonFromVault<T>(row.encrypted_envelope);
        if (decrypted !== null) {
          results.set(row.tenant_id, structuredClone(decrypted));
          if (!txState) {
            setBoundedMemoryVaultEntry(row.tenant_id, decrypted);
            try {
              fs.writeFileSync(getEncryptedVaultFilePath(row.tenant_id), row.encrypted_envelope, {
                encoding: 'utf8',
                mode: 0o600,
              });
            } catch {
              // ignore ephemeral FS cache mirror failure
            }
          }
        }
      }
      if (!txState) {
        for (const safeId of uniqueSafeIds) {
          if (!results.has(safeId)) {
            memoryVaultCache.delete(safeId);
            try {
              const encPath = getEncryptedVaultFilePath(safeId);
              if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
            } catch {
              // ignore ephemeral FS unlink failure
            }
          }
        }
      }
      return results;
    } catch (err: unknown) {
      if (txClient) {
        throw err;
      }
      warnServerFallback('vault:postgres-batch-read-fallback', err);
    }
  }

  for (const safeId of uniqueSafeIds) {
    const val = loadTenantVaultSync<T | null>(safeId, null);
    if (val !== null) {
      results.set(safeId, val);
    }
  }
  return results;
}

/**
 * Awaited cloud-first write: encrypts tenant credentials/state with AES-256-GCM, writes to `/tmp`,
 * and awaits the Postgres upsert when `DATABASE_URL` is set so Vercel Serverless functions never
 * freeze before the transaction commits. Inside an active PG transaction, memory & `/tmp` updates
 * are deferred until `COMMIT` succeeds so rollbacks never poison local caches.
 */
export async function saveTenantVaultAsync<T>(tenantId: string, data: T): Promise<void> {
  const safeId = sanitizeTenantId(tenantId);
  const envelope = encryptJsonForVault(data);

  const txState = getActivePgTxState();
  const txClient = txState?.client;
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      await queryRunner.query(
        `INSERT INTO thresh_tenant_vault (tenant_id, encrypted_envelope, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (tenant_id)
         DO UPDATE SET encrypted_envelope = EXCLUDED.encrypted_envelope, updated_at = NOW();`,
        [safeId, envelope]
      );
    } catch (err: unknown) {
      warnServerFallback('vault:postgres-upsert', err);
      throw err;
    }
  }

  if (txState) {
    txState.touchedKeys.add(safeId);
    txState.pendingVaultDeletes.delete(safeId);
    txState.pendingVaultWrites.set(safeId, { data: structuredClone(data), envelope });
    return;
  }

  setBoundedMemoryVaultEntry(safeId, structuredClone(data));
  try {
    const encPath = getEncryptedVaultFilePath(safeId);
    fs.writeFileSync(encPath, envelope, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // ignore ephemeral FS write errors
  }
}

export const VAULT_COOKIE_NAME = 'thresh_vault';
export const USER_VAULT_COOKIE_NAME = 'thresh_user';
const VAULT_COOKIE_TTL_SECS = 365 * 24 * 60 * 60; // 365 days (sliding across deploys)

export interface CompactCookieVaultPayload {
  sid: string;
  stravaAccessToken?: string;
  stravaRefreshToken?: string;
  stravaExpiresAt?: number;
  stravaAthleteId?: string;
  stravaAthleteName?: string;
  stravaClientId?: string;
  stravaMeasurementPreference?: 'mi' | 'km';
  stravaGrantedScope?: string;
  stravaSyncPolicy?: {
    window: '90d' | '180d' | '365d' | 'all' | 'none';
    importProfileAndGear: boolean;
    confirmedAt: string;
    grantedScope?: string;
  };
  intervalsApiKey?: string;
  intervalsAccessToken?: string;
  intervalsScope?: string;
  intervalsTokenType?: string;
  intervalsAthleteId?: string;
  intervalsAthleteName?: string;
  wahooAccessToken?: string;
  wahooRefreshToken?: string;
  wahooExpiresAt?: number;
  wahooScope?: string;
  wahooUserId?: string;
  wahooAthleteName?: string;
  polarAccessToken?: string;
  polarUserId?: string;
  polarAthleteName?: string;
  polarExpiresAt?: number;
  polarScope?: string;
  garminPersonalApiKey?: string;
  garminOAuthAccessToken?: string;
  garminOAuthRefreshToken?: string;
  garminOAuthExpiresAt?: number;
  corosAccessToken?: string;
  corosRefreshToken?: string;
  corosExpiresAt?: number;
  corosAthleteId?: string;
  corosAthleteName?: string;
}

/**
 * Encrypts a compact credential bundle (< 3KB) into an HttpOnly AES-256-GCM cookie so
 * stateless Vercel Serverless deployments without `DATABASE_URL` still preserve tokens across Lambdas.
 */
export function buildEncryptedVaultCookieHeader(
  payload: CompactCookieVaultPayload,
  isSecure: boolean
): string | null {
  const envelope = encryptJsonForVault(payload);
  const encoded = encodeURIComponent(envelope);
  if (encoded.length > 3700) {
    return null;
  }
  const parts = [
    `${VAULT_COOKIE_NAME}=${encoded}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${VAULT_COOKIE_TTL_SECS}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearVaultCookieHeader(): string {
  return `${VAULT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/**
 * Encrypts a compact ThreshUser identity record (< 3.5KB) into an HttpOnly AES-256-GCM
 * cookie so Google/Magic-Link/Passkey sessions survive Vercel cold starts without DATABASE_URL.
 */
export function buildEncryptedUserCookieHeader(
  userPayload: unknown,
  isSecure: boolean
): string | null {
  const envelope = encryptJsonForVault(userPayload);
  const encoded = encodeURIComponent(envelope);
  if (encoded.length > 3700) {
    return null;
  }
  const parts = [
    `${USER_VAULT_COOKIE_NAME}=${encoded}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${VAULT_COOKIE_TTL_SECS}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearUserCookieHeader(): string {
  return `${USER_VAULT_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/**
 * Purges a tenant's encrypted vault from memory, `/tmp`, and Postgres.
 */
export async function deleteTenantVault(tenantId: string): Promise<void> {
  const safeId = sanitizeTenantId(tenantId);
  const txState = getActivePgTxState();
  const txClient = txState?.client;
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      await queryRunner.query('DELETE FROM thresh_tenant_vault WHERE tenant_id = $1', [safeId]);
    } catch (err: unknown) {
      warnServerFallback('vault:postgres-delete', err);
      throw err;
    }
  }
  if (txState) {
    txState.touchedKeys.add(safeId);
    txState.pendingVaultWrites.delete(safeId);
    txState.pendingVaultDeletes.add(safeId);
    return;
  }
  memoryVaultCache.delete(safeId);
  try {
    const encPath = getEncryptedVaultFilePath(safeId);
    if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
  } catch (err: unknown) {
    warnServerFallback('vault:local-unlink', err);
  }
}

function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Scans tenant vault records matching any sanitized prefix (across Postgres `thresh_tenant_vault`,
 * local hot memory cache, and `/tmp/thresh-vault-*.enc` files), decrypts each entry, and deletes
 * every entry where `predicate(payload, tenantId)` returns true.
 */
export async function deleteTenantVaultsMatchingPrefixAsync(
  prefixes: string[],
  predicate: (payload: unknown, tenantId: string) => boolean
): Promise<string[]> {
  const safePrefixes = Array.from(
    new Set(
      (prefixes || [])
        .map((p) => {
          try {
            return sanitizeTenantId(p);
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    )
  );
  if (safePrefixes.length === 0) return [];

  const matchedIds = new Set<string>();
  const seenCandidates = new Map<string, unknown>();

  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const runner = txClient || pool!;
      const likePatterns = safePrefixes.map((p) => `${escapeSqlLikePattern(p)}%`);
      const whereClause = likePatterns
        .map((_p, idx) => `tenant_id LIKE $${idx + 1} ESCAPE '\\'`)
        .join(' OR ');
      const res = await runner.query<{ tenant_id: string; encrypted_envelope: string }>(
        `SELECT tenant_id, encrypted_envelope FROM thresh_tenant_vault WHERE ${whereClause}`,
        likePatterns
      );
      for (const row of res.rows) {
        const decrypted = decryptJsonFromVault<unknown>(row.encrypted_envelope);
        if (decrypted !== null) {
          seenCandidates.set(row.tenant_id, decrypted);
        }
      }
    } catch (err: unknown) {
      warnServerFallback('vault:prefix-scan-postgres', err);
      if (txClient) throw err;
    }
  }

  for (const [k, entry] of memoryVaultCache.entries()) {
    if (!seenCandidates.has(k) && safePrefixes.some((p) => k.startsWith(p))) {
      seenCandidates.set(k, entry.value);
    }
  }

  try {
    const tmpFiles = fs.readdirSync('/tmp');
    const filePrefixBase = 'thresh-vault-';
    for (const fileName of tmpFiles) {
      if (!fileName.startsWith(filePrefixBase) || !fileName.endsWith('.enc')) continue;
      const tenantId = fileName.slice(filePrefixBase.length, -4);
      if (!tenantId || seenCandidates.has(tenantId)) continue;
      if (!safePrefixes.some((p) => tenantId.startsWith(p))) continue;
      try {
        const raw = fs.readFileSync(`/tmp/${fileName}`, 'utf8').trim();
        const decrypted = decryptJsonFromVault<unknown>(raw);
        if (decrypted !== null) {
          seenCandidates.set(tenantId, decrypted);
        }
      } catch {
        // ignore unreadable temp file
      }
    }
  } catch {
    // ignore /tmp scan errors
  }

  for (const [tenantId, payload] of seenCandidates.entries()) {
    try {
      if (predicate(payload, tenantId)) {
        matchedIds.add(tenantId);
      }
    } catch {
      // skip faulty predicate check on unrelated doc
    }
  }

  for (const tenantId of matchedIds) {
    await deleteTenantVault(tenantId).catch(() => undefined);
  }

  return Array.from(matchedIds);
}

const vaultOperationQueues = new Map<string, Promise<unknown>>();
const activeVaultLocks = new AsyncLocalStorage<Set<string>>();

function withLocalVaultMutex<T>(safeId: string, fn: () => Promise<T>): Promise<T> {
  const held = activeVaultLocks.getStore();
  if (held && held.has(safeId)) {
    return fn();
  }
  const prev = vaultOperationQueues.get(safeId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(() => {
    const nextHeld = new Set(held || []);
    nextHeld.add(safeId);
    return activeVaultLocks.run(nextHeld, fn);
  });
  vaultOperationQueues.set(safeId, next);
  return next.finally(() => {
    if (vaultOperationQueues.get(safeId) === next) {
      vaultOperationQueues.delete(safeId);
    }
  });
}

function shouldUseDistributedVaultLock(rawKey: string, safeId: string): boolean {
  return (
    safeId === 'teams_index_v1' ||
    safeId === 'deleted_users_tombstones_v1' ||
    safeId === 'email_account_directory_v1' ||
    rawKey.startsWith('public_meet:') ||
    rawKey.startsWith('public_field_pass:') ||
    safeId.startsWith('public_meet') ||
    safeId.startsWith('public_field_pass') ||
    safeId.startsWith('user_') ||
    safeId.startsWith('athlete_state_')
  );
}

/**
 * Serializes mutations across Vercel Serverless Lambdas using a per-runtime mutex plus
 * a Postgres transaction-scoped `pg_advisory_xact_lock(hashtext($1))` when Postgres is
 * configured. Safely reuses an active outer PG transaction when nested and falls back
 * cleanly to the in-process mutex when running in local encrypted-file mode.
 */
export async function withDistributedVaultLock<T>(
  lockKey: string,
  fn: () => Promise<T>,
  advisorySeed?: string
): Promise<T> {
  const safeId = sanitizeTenantId(lockKey);
  const effectiveSeed = String(advisorySeed || safeId).slice(0, 128);
  return withLocalVaultMutex(safeId, async () => {
    const existingTxState = getActivePgTxState();
    if (existingTxState) {
      await existingTxState.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        effectiveSeed,
      ]);
      return fn();
    }
    const pool = getPostgresPool();
    if (!pool || typeof pool.connect !== 'function') {
      return fn();
    }
    await ensurePostgresVaultSchema(pool);
    const client = await pool.connect();
    const txState: PgTxState = {
      client,
      pendingVaultWrites: new Map(),
      pendingVaultDeletes: new Set(),
      touchedKeys: new Set(),
    };
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '4000ms'");
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [effectiveSeed]);
      const result = await pgTxContext.run(txState, fn);
      await client.query('COMMIT');
      flushPgTxCacheState(txState);
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      invalidatePgTxTouchedKeys(txState);
      throw err;
    } finally {
      client.release();
    }
  });
}

/**
 * Serializes concurrent read-modify-write mutations per tenant vault key.
 * Automatically upgrades critical shared keys (`teams_index_v1`, `public_meet:*`,
 * `public_field_pass:*`, `user_*`, `athlete_state_*`, tombstones, email directory)
 * to `withDistributedVaultLock` (`pg_advisory_xact_lock`) when Postgres is configured.
 */
export async function withVaultLock<T>(
  tenantId: string,
  fn: () => Promise<T>
): Promise<T> {
  const safeId = sanitizeTenantId(tenantId);
  if (shouldUseDistributedVaultLock(tenantId, safeId)) {
    return withDistributedVaultLock(safeId, fn, safeId);
  }
  return withLocalVaultMutex(safeId, fn);
}

export interface NormalizedTeamMemberSyncInput {
  membershipId: string;
  userSid?: string;
  invitedEmail?: string;
  guardianEmails?: string[];
  role: string;
  status: string;
}

async function runNormalizedTeamSyncStatements(
  runner: pg.PoolClient,
  safeTeamId: string,
  metadata: { slug?: string; joinCode?: string; orgType?: string },
  envelope: string,
  members: NormalizedTeamMemberSyncInput[]
): Promise<void> {
  await runner.query(
    `INSERT INTO thresh_teams (team_id, slug, join_code, org_type, encrypted_doc, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (team_id)
     DO UPDATE SET
       slug = EXCLUDED.slug,
       join_code = EXCLUDED.join_code,
       org_type = EXCLUDED.org_type,
       encrypted_doc = EXCLUDED.encrypted_doc,
       updated_at = NOW();`,
    [
      safeTeamId,
      metadata.slug ? String(metadata.slug).trim().toLowerCase().slice(0, 80) : null,
      metadata.joinCode ? String(metadata.joinCode).trim().toUpperCase().slice(0, 32) : null,
      metadata.orgType ? String(metadata.orgType).slice(0, 32) : null,
      envelope,
    ]
  );
  await runner.query('DELETE FROM thresh_team_members WHERE team_id = $1', [safeTeamId]);
  if (members.length > 0) {
    const teamIds: string[] = [];
    const membershipIds: string[] = [];
    const userSids: Array<string | null> = [];
    const invitedEmails: Array<string | null> = [];
    const roles: string[] = [];
    const statuses: string[] = [];

    for (const m of members) {
      teamIds.push(safeTeamId);
      membershipIds.push(String(m.membershipId).slice(0, 64));
      userSids.push(m.userSid ? String(m.userSid).slice(0, 96) : null);
      invitedEmails.push(
        m.invitedEmail ? String(m.invitedEmail).trim().toLowerCase().slice(0, 160) : null
      );
      roles.push(String(m.role || 'ATHLETE').slice(0, 32));
      statuses.push(String(m.status || 'INVITED').slice(0, 32));
    }

    await runner.query(
      `INSERT INTO thresh_team_members (team_id, membership_id, user_sid, invited_email, role, status, updated_at)
       SELECT u.team_id, u.membership_id, u.user_sid, u.invited_email, u.role, u.status, NOW()
       FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[])
         AS u(team_id, membership_id, user_sid, invited_email, role, status)
       ON CONFLICT (team_id, membership_id)
       DO UPDATE SET
         user_sid = EXCLUDED.user_sid,
         invited_email = EXCLUDED.invited_email,
         role = EXCLUDED.role,
         status = EXCLUDED.status,
         updated_at = NOW();`,
      [teamIds, membershipIds, userSids, invitedEmails, roles, statuses]
    );
  }
  await runner.query('DELETE FROM thresh_team_guardian_emails WHERE team_id = $1', [safeTeamId]);
  const gTeamIds: string[] = [];
  const gMembershipIds: string[] = [];
  const gEmails: string[] = [];
  for (const m of members) {
    if (m.status === 'REVOKED') continue;
    const seen = new Set<string>();
    for (const rawEmail of m.guardianEmails || []) {
      const clean = String(rawEmail || '').trim().toLowerCase().slice(0, 160);
      if (!clean || !clean.includes('@') || seen.has(clean)) continue;
      seen.add(clean);
      gTeamIds.push(safeTeamId);
      gMembershipIds.push(String(m.membershipId).slice(0, 64));
      gEmails.push(clean);
    }
  }
  if (gTeamIds.length > 0) {
    await runner.query(
      `INSERT INTO thresh_team_guardian_emails (team_id, membership_id, guardian_email, updated_at)
       SELECT u.team_id, u.membership_id, u.guardian_email, NOW()
       FROM UNNEST($1::text[], $2::text[], $3::text[])
         AS u(team_id, membership_id, guardian_email)
       ON CONFLICT (team_id, membership_id, guardian_email)
       DO UPDATE SET updated_at = NOW();`,
      [gTeamIds, gMembershipIds, gEmails]
    );
  }
}

/**
 * Indexed Postgres lookup for team join codes and slugs (eliminates cross-Lambda lost updates
 * on the legacy JSON `teams_index_v1` directory when Postgres is configured).
 */
export async function findTeamIdByCodeOrSlugInPostgresAsync(
  rawCodeOrSlug: string,
  slugCandidate?: string
): Promise<string | null> {
  const clean = String(rawCodeOrSlug || '').trim();
  if (!clean) return null;
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const cleanUpper = clean.toUpperCase().slice(0, 32);
    const cleanLower = clean.toLowerCase().slice(0, 80);
    const slugAlt = (slugCandidate || cleanLower).toLowerCase().slice(0, 80);
    const res = await runner.query<{ team_id: string }>(
      `SELECT team_id
       FROM thresh_teams
       WHERE join_code = $1
          OR slug = $2
          OR slug = $3
       LIMIT 1`,
      [cleanUpper, cleanLower, slugAlt]
    );
    return res.rows[0]?.team_id || null;
  } catch (err: unknown) {
    warnServerFallback('vault:find-team-by-code-or-slug', err);
    return null;
  }
}

/**
 * Mirrors encrypted team metadata & membership rows into normalized Postgres tables when
 * `DATABASE_URL` is configured, enabling indexed lookups and database-level row locking.
 */
export async function syncNormalizedTeamPostgresAsync(
  teamId: string,
  metadata: { slug?: string; joinCode?: string; orgType?: string },
  docPayload: unknown,
  members: NormalizedTeamMemberSyncInput[]
): Promise<void> {
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return;
  const safeTeamId = sanitizeTenantId(teamId);
  const envelope = encryptJsonForVault(docPayload);

  if (txClient) {
    await txClient.query('SAVEPOINT sync_norm_team');
    try {
      await runNormalizedTeamSyncStatements(txClient, safeTeamId, metadata, envelope, members);
      await txClient.query('RELEASE SAVEPOINT sync_norm_team');
    } catch (err: unknown) {
      await txClient.query('ROLLBACK TO SAVEPOINT sync_norm_team').catch(() => undefined);
      warnServerFallback('vault:sync-normalized-team', err);
      throw err;
    }
    return;
  }

  await ensurePostgresVaultSchema(pool!);
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    await runNormalizedTeamSyncStatements(client, safeTeamId, metadata, envelope, members);
    await client.query('COMMIT');
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    warnServerFallback('vault:sync-normalized-team', err);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Serializes team document mutations with both per-runtime mutex and Postgres advisory/row locking
 * when `DATABASE_URL` is configured, preventing cross-Lambda concurrent QR claim races.
 */
export async function withTeamRowLock<T>(
  teamId: string,
  fn: () => Promise<T>
): Promise<T> {
  const safeTeamId = sanitizeTenantId(teamId);
  const lockKey = `team_doc_${safeTeamId.slice(0, 40)}`;
  return withDistributedVaultLock(lockKey, fn, safeTeamId);
}

export interface PersistedAuditLogEntry {
  eventId: string;
  createdAt: string;
  teamId: string;
  actorSid: string;
  action: string;
  targetId?: string;
  metadata: Record<string, unknown>;
}

const MAX_LOCAL_AUDIT_ENTRIES = 500;

function auditVaultKey(teamId: string): string {
  return `audit_log_${sanitizeTenantId(teamId).slice(0, 40)}`;
}

/**
 * Appends an immutable governance/safeguarding audit record to encrypted tenant storage and Postgres
 * `thresh_audit_log` (when configured).
 */
export async function appendAuditLogAsync(params: {
  teamId: string;
  actorSid: string;
  action: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}): Promise<PersistedAuditLogEntry> {
  const entry: PersistedAuditLogEntry = {
    eventId: `aud_${crypto.randomBytes(8).toString('hex')}`,
    createdAt: new Date().toISOString(),
    teamId: sanitizeTenantId(params.teamId),
    actorSid: String(params.actorSid || 'system').slice(0, 96),
    action: String(params.action || 'UNKNOWN').slice(0, 64),
    ...(params.targetId ? { targetId: String(params.targetId).slice(0, 96) } : {}),
    metadata: params.metadata || {},
  };

  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  let persistedToPostgresAuditTable = false;
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      const insertRes = await queryRunner.query<{ event_id: string }>(
        `INSERT INTO thresh_audit_log (event_id, created_at, team_id, actor_sid, action, target_id, metadata_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [
          entry.eventId,
          entry.createdAt,
          entry.teamId,
          entry.actorSid,
          entry.action,
          entry.targetId || null,
          JSON.stringify(entry.metadata),
        ]
      );
      persistedToPostgresAuditTable = Array.isArray(insertRes?.rows) && insertRes.rows.length > 0;
    } catch (err: unknown) {
      warnServerFallback('audit:postgres-insert', err);
      throw err;
    }
  }

  // Skip redundant read-modify-write of audit_log_<teamId> in thresh_tenant_vault
  // once Postgres thresh_audit_log has persisted the immutable audit row.
  if (!persistedToPostgresAuditTable) {
    const key = auditVaultKey(entry.teamId);
    await withVaultLock(key, async () => {
      const existing = await loadTenantVaultAsync<PersistedAuditLogEntry[]>(key, []);
      const next = [...existing, entry].slice(-MAX_LOCAL_AUDIT_ENTRIES);
      await saveTenantVaultAsync(key, next);
    });
  }

  return entry;
}

export async function listTeamAuditLogAsync(
  teamId: string,
  limit = 100
): Promise<PersistedAuditLogEntry[]> {
  const safeTeamId = sanitizeTenantId(teamId);
  const clampedLimit = Math.max(1, Math.min(250, Math.round(limit)));
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (txClient || pool) {
    try {
      if (!txClient && pool) {
        await ensurePostgresVaultSchema(pool);
      }
      const queryRunner = txClient || pool!;
      const res = await queryRunner.query<{
        event_id: string;
        created_at: Date | string;
        team_id: string;
        actor_sid: string;
        action: string;
        target_id: string | null;
        metadata_json: string;
      }>(
        `SELECT event_id, created_at, team_id, actor_sid, action, target_id, metadata_json
         FROM thresh_audit_log
         WHERE team_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [safeTeamId, clampedLimit]
      );
      if (res.rows.length > 0) {
        return res.rows.map((r) => ({
          eventId: r.event_id,
          createdAt:
            r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          teamId: r.team_id,
          actorSid: r.actor_sid,
          action: r.action,
          ...(r.target_id ? { targetId: r.target_id } : {}),
          metadata: (() => {
            try {
              return JSON.parse(r.metadata_json) as Record<string, unknown>;
            } catch {
              return {};
            }
          })(),
        }));
      }
    } catch (err: unknown) {
      if (txClient) throw err;
      warnServerFallback('audit:postgres-list-fallback', err);
    }
  }

  const local = await loadTenantVaultAsync<PersistedAuditLogEntry[]>(auditVaultKey(safeTeamId), []);
  return [...local].reverse().slice(0, clampedLimit);
}

/**
 * Atomic Postgres distributed rate-limit counter in `thresh_rate_limits`.
 * Returns `null` when Postgres is unconfigured or unreachable so callers can fall back cleanly.
 */
export async function consumeRateLimitPostgresAsync(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSecs: number; remaining: number } | null> {
  const cleanKey = String(key || '').trim().slice(0, 180);
  if (!cleanKey) {
    return { allowed: true, retryAfterSecs: 0, remaining: Math.max(0, limit) };
  }
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const now = Date.now();
    const nextExpiresAt = now + Math.max(1000, Math.floor(windowMs));
    const res = await runner.query<{ request_count: number | string; expires_at: number | string }>(
      `INSERT INTO thresh_rate_limits (rate_key, window_start, request_count, expires_at)
       VALUES ($1, $2, 1, $3)
       ON CONFLICT (rate_key) DO UPDATE SET
         window_start = CASE
           WHEN thresh_rate_limits.expires_at <= $2 THEN $2
           ELSE thresh_rate_limits.window_start
         END,
         request_count = CASE
           WHEN thresh_rate_limits.expires_at <= $2 THEN 1
           ELSE thresh_rate_limits.request_count + 1
         END,
         expires_at = CASE
           WHEN thresh_rate_limits.expires_at <= $2 THEN $3
           ELSE thresh_rate_limits.expires_at
         END
       RETURNING request_count, expires_at`,
      [cleanKey, now, nextExpiresAt]
    );

    if (res.rows.length === 0) return null;
    const count = Number(res.rows[0].request_count);
    const expiresAt = Number(res.rows[0].expires_at);
    const allowed = count <= limit;

    return {
      allowed,
      retryAfterSecs: allowed ? 0 : Math.max(1, Math.ceil((expiresAt - now) / 1000)),
      remaining: Math.max(0, limit - count),
    };
  } catch (err: unknown) {
    warnServerFallback('rate-limit:postgres', err);
    return null;
  }
}

/**
 * Awaited cleanup helper for expired `thresh_rate_limits` rows, designed for hourly cron
 * hygiene (`webhookRouter.ts`) so serverless Lambdas never orphan fire-and-forget DELETEs.
 */
export async function pruneExpiredPostgresRateLimitsAsync(
  nowMs = Date.now()
): Promise<{ postgresConfigured: boolean; rateLimitsPruned: number; error?: string }> {
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) {
    return { postgresConfigured: false, rateLimitsPruned: 0 };
  }
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const res = await runner.query('DELETE FROM thresh_rate_limits WHERE expires_at <= $1', [
      nowMs,
    ]);
    return {
      postgresConfigured: true,
      rateLimitsPruned: Number(res?.rowCount || 0),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === '42P01') {
      return { postgresConfigured: true, rateLimitsPruned: 0 };
    }
    warnServerFallback('rate-limit:postgres-prune', err);
    return {
      postgresConfigured: true,
      rateLimitsPruned: 0,
      error: err instanceof Error ? err.message : 'Rate limit prune error',
    };
  }
}

export async function resetRateLimitsPostgresForTesting(prefix?: string): Promise<void> {
  const pool = getPostgresPool();
  if (!pool) return;
  try {
    await ensurePostgresVaultSchema(pool);
    if (prefix) {
      await pool.query('DELETE FROM thresh_rate_limits WHERE rate_key LIKE $1', [
        `${prefix}%`,
      ]);
    } else {
      await pool.query('DELETE FROM thresh_rate_limits');
    }
  } catch {
    // ignore cleanup errors in tests
  }
}

/**
 * Deletes ALL team-scoped normalized Postgres rows and team vault keys for a purged or deleted team
 * (FERPA / COPPA 30-day LEA Student Data purge compliance).
 */
export async function deleteTeamPostgresRowsAsync(teamId: string): Promise<void> {
  const safeTeamId = sanitizeTenantId(teamId);
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return;

  const teamVaultKeys = Array.from(
    new Set(
      [
        `team_doc_${safeTeamId.slice(0, 40)}`,
        `team_doc_${safeTeamId}`,
        `team_events_${safeTeamId}`,
        `team_rsvps_${safeTeamId}`,
        `audit_log_${safeTeamId.slice(0, 40)}`,
        `audit_log_${safeTeamId}`,
        `team_field_logs_${safeTeamId.slice(0, 48)}`,
        `team_field_logs_${safeTeamId}`,
        `team_parent_email_subs_${safeTeamId.slice(0, 40)}`,
        `team_parent_email_subs_${safeTeamId}`,
      ].map((k) => sanitizeTenantId(k))
    )
  );

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    await runner.query('DELETE FROM thresh_team_guardian_emails WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_team_event_rsvps WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_team_events WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_team_messages WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_team_members WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_stripe_events WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_audit_log WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_teams WHERE team_id = $1', [safeTeamId]);
    await runner.query('DELETE FROM thresh_tenant_vault WHERE tenant_id = ANY($1::text[])', [
      teamVaultKeys,
    ]);
  } catch (err: unknown) {
    warnServerFallback('vault:delete-team-postgres', err);
    if (txClient) throw err;
  }
}

/**
 * Deletes normalized Postgres rows (`thresh_team_guardian_emails`, `thresh_team_event_rsvps`,
 * `thresh_team_members`) and scrubs PII in `thresh_audit_log` for an erased athlete/user or
 * declined minor consent (matching membershipId, injuryCaseId, userSids, emails, and `metadata_json`).
 */
export async function deleteMemberPostgresRowsAsync(params: {
  teamId?: string;
  membershipIds?: string[];
  injuryCaseIds?: string[];
  userSids?: string[];
  emails?: string[];
}): Promise<void> {
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return;

  const safeTeamId = params.teamId ? sanitizeTenantId(params.teamId) : undefined;
  const membershipIds = Array.from(
    new Set((params.membershipIds || []).map((v) => String(v || '').trim()).filter(Boolean))
  );
  const injuryCaseIds = Array.from(
    new Set((params.injuryCaseIds || []).map((v) => String(v || '').trim()).filter(Boolean))
  );
  const auditTargetIds = Array.from(new Set([...membershipIds, ...injuryCaseIds]));
  const userSids = Array.from(
    new Set((params.userSids || []).map((v) => String(v || '').trim()).filter(Boolean))
  );
  const emails = Array.from(
    new Set((params.emails || []).map((v) => String(v || '').trim().toLowerCase()).filter(Boolean))
  );

  if (auditTargetIds.length === 0 && userSids.length === 0 && emails.length === 0) {
    return;
  }

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    if (membershipIds.length > 0) {
      if (safeTeamId) {
        await runner.query(
          'DELETE FROM thresh_team_guardian_emails WHERE team_id = $1 AND membership_id = ANY($2::text[])',
          [safeTeamId, membershipIds]
        );
        await runner.query(
          'DELETE FROM thresh_team_event_rsvps WHERE team_id = $1 AND membership_id = ANY($2::text[])',
          [safeTeamId, membershipIds]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE team_id = $1 AND membership_id = ANY($2::text[])',
          [safeTeamId, membershipIds]
        );
      } else {
        await runner.query(
          'DELETE FROM thresh_team_guardian_emails WHERE membership_id = ANY($1::text[])',
          [membershipIds]
        );
        await runner.query(
          'DELETE FROM thresh_team_event_rsvps WHERE membership_id = ANY($1::text[])',
          [membershipIds]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE membership_id = ANY($1::text[])',
          [membershipIds]
        );
      }
    }
    if (auditTargetIds.length > 0) {
      if (safeTeamId) {
        await runner.query(
          `UPDATE thresh_audit_log
           SET metadata_json = '{"redacted":true}'
           WHERE team_id = $1
             AND (
               target_id = ANY($2::text[])
               OR EXISTS (
                 SELECT 1 FROM unnest($2::text[]) AS tid
                 WHERE strpos(metadata_json, tid) > 0
               )
             )`,
          [safeTeamId, auditTargetIds]
        );
      } else {
        await runner.query(
          `UPDATE thresh_audit_log
           SET metadata_json = '{"redacted":true}'
           WHERE target_id = ANY($1::text[])
              OR EXISTS (
                SELECT 1 FROM unnest($1::text[]) AS tid
                WHERE strpos(metadata_json, tid) > 0
              )`,
          [auditTargetIds]
        );
      }
    }
    if (userSids.length > 0) {
      if (safeTeamId) {
        await runner.query(
          `DELETE FROM thresh_team_guardian_emails
           WHERE team_id = $1
             AND membership_id IN (
               SELECT membership_id FROM thresh_team_members
               WHERE team_id = $1 AND user_sid = ANY($2::text[])
             )`,
          [safeTeamId, userSids]
        );
        await runner.query(
          `DELETE FROM thresh_team_event_rsvps
           WHERE team_id = $1
             AND (
               updated_by_sid = ANY($2::text[])
               OR membership_id IN (
                 SELECT membership_id FROM thresh_team_members
                 WHERE team_id = $1 AND user_sid = ANY($2::text[])
               )
             )`,
          [safeTeamId, userSids]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE team_id = $1 AND user_sid = ANY($2::text[])',
          [safeTeamId, userSids]
        );
        await runner.query(
          `UPDATE thresh_audit_log
           SET actor_sid = 'deleted_user', metadata_json = '{"redacted":true}'
           WHERE team_id = $1 AND actor_sid = ANY($2::text[])`,
          [safeTeamId, userSids]
        );
      } else {
        await runner.query(
          `DELETE FROM thresh_team_guardian_emails
           WHERE (team_id, membership_id) IN (
             SELECT team_id, membership_id FROM thresh_team_members
             WHERE user_sid = ANY($1::text[])
           )`,
          [userSids]
        );
        await runner.query(
          `DELETE FROM thresh_team_event_rsvps
           WHERE updated_by_sid = ANY($1::text[])
              OR (team_id, membership_id) IN (
                SELECT team_id, membership_id FROM thresh_team_members
                WHERE user_sid = ANY($1::text[])
              )`,
          [userSids]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE user_sid = ANY($1::text[])',
          [userSids]
        );
        await runner.query(
          `UPDATE thresh_audit_log
           SET actor_sid = 'deleted_user', metadata_json = '{"redacted":true}'
           WHERE actor_sid = ANY($1::text[])`,
          [userSids]
        );
      }
    }
    if (emails.length > 0) {
      if (safeTeamId) {
        await runner.query(
          `DELETE FROM thresh_team_guardian_emails
           WHERE team_id = $1
             AND (
               guardian_email = ANY($2::text[])
               OR membership_id IN (
                 SELECT membership_id FROM thresh_team_members
                 WHERE team_id = $1 AND invited_email = ANY($2::text[])
               )
             )`,
          [safeTeamId, emails]
        );
        await runner.query(
          `DELETE FROM thresh_team_event_rsvps
           WHERE team_id = $1
             AND membership_id IN (
               SELECT membership_id FROM thresh_team_members
               WHERE team_id = $1 AND invited_email = ANY($2::text[])
             )`,
          [safeTeamId, emails]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE team_id = $1 AND invited_email = ANY($2::text[])',
          [safeTeamId, emails]
        );
      } else {
        await runner.query(
          `DELETE FROM thresh_team_guardian_emails
           WHERE guardian_email = ANY($1::text[])
              OR (team_id, membership_id) IN (
                SELECT team_id, membership_id FROM thresh_team_members
                WHERE invited_email = ANY($1::text[])
              )`,
          [emails]
        );
        await runner.query(
          `DELETE FROM thresh_team_event_rsvps
           WHERE (team_id, membership_id) IN (
             SELECT team_id, membership_id FROM thresh_team_members
             WHERE invited_email = ANY($1::text[])
           )`,
          [emails]
        );
        await runner.query(
          'DELETE FROM thresh_team_members WHERE invited_email = ANY($1::text[])',
          [emails]
        );
      }
    }
  } catch (err: unknown) {
    warnServerFallback('vault:delete-member-postgres', err);
    if (txClient) throw err;
  }
}

export interface FunnelEventDbRow {
  event_name: string;
  created_at?: string;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  src?: string | null;
  referrer_host?: string | null;
  landing_path?: string | null;
  role?: string | null;
  tier?: string | null;
  event_count?: number;
}

export async function insertFunnelEventPostgresAsync(
  row: Omit<FunnelEventDbRow, 'created_at' | 'event_count'>
): Promise<boolean | null> {
  const pool = getPostgresPool();
  if (!pool) return null;
  try {
    await ensurePostgresVaultSchema(pool);
    await pool.query(
      `INSERT INTO thresh_funnel_events (
         event_name, utm_source, utm_medium, utm_campaign, utm_content, src,
         referrer_host, landing_path, role, tier
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        row.event_name,
        row.utm_source || null,
        row.utm_medium || null,
        row.utm_campaign || null,
        row.utm_content || null,
        row.src || null,
        row.referrer_host || null,
        row.landing_path || null,
        row.role || null,
        row.tier || null,
      ]
    );
    return true;
  } catch (err: unknown) {
    warnServerFallback('vault:insert-funnel-event-postgres', err);
    return null;
  }
}

export async function queryFunnelEventsPostgresAsync(
  sinceIso: string,
  limit = 10000
): Promise<FunnelEventDbRow[] | null> {
  const pool = getPostgresPool();
  if (!pool) return null;
  try {
    await ensurePostgresVaultSchema(pool);
    const cappedLimit = Math.max(1, Math.min(10000, Math.floor(limit)));
    const res = await pool.query<FunnelEventDbRow>(
      `SELECT event_name,
              TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS created_at,
              utm_source,
              utm_medium,
              utm_campaign,
              referrer_host,
              COALESCE(NULLIF(role, ''), 'UNKNOWN') AS role,
              tier,
              COUNT(*)::int AS event_count
       FROM thresh_funnel_events
       WHERE created_at >= $1::timestamptz
       GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
       ORDER BY created_at DESC
       LIMIT $2`,
      [sinceIso, cappedLimit]
    );
    return res.rows;
  } catch (err: unknown) {
    warnServerFallback('vault:query-funnel-events-postgres', err);
    return null;
  }
}

export const DELETED_USERS_TOMBSTONES_KEY = 'deleted_users_tombstones_v1';

export async function markDeletedUserTombstoneAsync(userId: string): Promise<void> {
  const cleanId = String(userId || '').trim();
  if (!cleanId.startsWith('usr_')) return;
  await withVaultLock(DELETED_USERS_TOMBSTONES_KEY, async () => {
    const existing = await loadTenantVaultAsync<{ ids?: Record<string, string> }>(
      DELETED_USERS_TOMBSTONES_KEY,
      { ids: {} }
    );
    const ids = { ...(existing?.ids || {}) };
    ids[cleanId] = new Date().toISOString();
    const entries = Object.entries(ids);
    const trimmed =
      entries.length > 5000
        ? Object.fromEntries(entries.sort((a, b) => a[1].localeCompare(b[1])).slice(-5000))
        : ids;
    await saveTenantVaultAsync(DELETED_USERS_TOMBSTONES_KEY, { ids: trimmed });
  });
}

export async function isUserDeletedTombstoneAsync(userId: string): Promise<boolean> {
  const cleanId = String(userId || '').trim();
  if (!cleanId.startsWith('usr_')) return false;
  const existing = await loadTenantVaultAsync<{ ids?: Record<string, string> }>(
    DELETED_USERS_TOMBSTONES_KEY,
    { ids: {} }
  );
  return Boolean(existing?.ids && Object.prototype.hasOwnProperty.call(existing.ids, cleanId));
}

export async function lookupStripeEventPostgresAsync(params: {
  eventId: string;
  customerId?: string;
  subscriptionId?: string;
}): Promise<{ alreadyProcessed: boolean; resolvedTeamId?: string } | null> {
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const dupRes = await runner.query<{ event_id: string }>(
      'SELECT event_id FROM thresh_stripe_events WHERE event_id = $1 LIMIT 1',
      [params.eventId]
    );
    if (dupRes.rows.length > 0) {
      return { alreadyProcessed: true };
    }

    let resolvedTeamId: string | undefined;
    if (params.subscriptionId) {
      const subRes = await runner.query<{ team_id: string | null }>(
        `SELECT team_id FROM thresh_stripe_events
         WHERE subscription_id = $1 AND team_id IS NOT NULL
         ORDER BY processed_at DESC LIMIT 1`,
        [params.subscriptionId]
      );
      if (subRes.rows[0]?.team_id) resolvedTeamId = subRes.rows[0].team_id;
    }
    if (!resolvedTeamId && params.customerId) {
      const custRes = await runner.query<{ team_id: string | null }>(
        `SELECT team_id FROM thresh_stripe_events
         WHERE customer_id = $1 AND team_id IS NOT NULL
         ORDER BY processed_at DESC LIMIT 1`,
        [params.customerId]
      );
      if (custRes.rows[0]?.team_id) resolvedTeamId = custRes.rows[0].team_id;
    }
    return { alreadyProcessed: false, resolvedTeamId };
  } catch (err: unknown) {
    warnServerFallback('stripe:postgres-lookup', err);
    if (txClient) throw err;
    return null;
  }
}

export async function recordStripeEventPostgresAsync(params: {
  eventId: string;
  eventType: string;
  teamId?: string;
  customerId?: string;
  subscriptionId?: string;
}): Promise<{ inserted: boolean } | null> {
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;

  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const res = await runner.query<{ event_id: string }>(
      `INSERT INTO thresh_stripe_events (event_id, event_type, team_id, customer_id, subscription_id, status, processed_at)
       VALUES ($1, $2, $3, $4, $5, 'PROCESSED', NOW())
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [
        params.eventId,
        params.eventType,
        params.teamId || null,
        params.customerId || null,
        params.subscriptionId || null,
      ]
    );
    return { inserted: res.rows.length > 0 };
  } catch (err: unknown) {
    warnServerFallback('stripe:postgres-record', err);
    throw err;
  }
}

export async function listTeamEventsPostgresAsync<T>(teamId: string): Promise<T[] | null> {
  const safeTeamId = sanitizeTenantId(teamId);
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!safeTeamId || (!txClient && !pool)) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const res = await runner.query<{ encrypted_payload: string }>(
      `SELECT encrypted_payload
       FROM thresh_team_events
       WHERE team_id = $1
       ORDER BY date_iso ASC, updated_at DESC`,
      [safeTeamId]
    );
    const items: T[] = [];
    for (const row of res.rows) {
      const parsed = decryptJsonFromVault<T>(row.encrypted_payload);
      if (parsed !== null) {
        items.push(parsed);
      }
    }
    return items;
  } catch (err: unknown) {
    warnServerFallback('team-events:postgres-list', err);
    if (txClient) throw err;
    return null;
  }
}

export async function upsertTeamEventPostgresAsync(params: {
  teamId: string;
  eventId: string;
  dateIso: string;
  eventType: string;
  eventPayload: unknown;
}): Promise<boolean | null> {
  const safeTeamId = sanitizeTenantId(params.teamId);
  const cleanEventId = String(params.eventId || '').trim();
  if (!safeTeamId || !cleanEventId) return null;
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const encryptedPayload = encryptJsonForVault(params.eventPayload);
    await runner.query(
      `INSERT INTO thresh_team_events (team_id, event_id, date_iso, event_type, encrypted_payload, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (team_id, event_id)
       DO UPDATE SET
         date_iso = EXCLUDED.date_iso,
         event_type = EXCLUDED.event_type,
         encrypted_payload = EXCLUDED.encrypted_payload,
         updated_at = NOW()`,
      [safeTeamId, cleanEventId, params.dateIso, params.eventType, encryptedPayload]
    );
    return true;
  } catch (err: unknown) {
    warnServerFallback('team-events:postgres-upsert', err);
    if (txClient) throw err;
    return null;
  }
}

export async function deleteTeamEventPostgresAsync(
  teamId: string,
  eventId: string
): Promise<boolean | null> {
  const safeTeamId = sanitizeTenantId(teamId);
  const cleanEventId = String(eventId || '').trim();
  if (!safeTeamId || !cleanEventId) return null;
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    await runner.query('DELETE FROM thresh_team_event_rsvps WHERE team_id = $1 AND event_id = $2', [
      safeTeamId,
      cleanEventId,
    ]);
    const res = await runner.query(
      'DELETE FROM thresh_team_events WHERE team_id = $1 AND event_id = $2',
      [safeTeamId, cleanEventId]
    );
    return (res.rowCount || 0) > 0;
  } catch (err: unknown) {
    warnServerFallback('team-events:postgres-delete', err);
    if (txClient) throw err;
    return null;
  }
}

export interface PostgresTeamEventRsvpRow {
  team_id: string;
  event_id: string;
  membership_id: string;
  status: string;
  travel_mode: string | null;
  note: string | null;
  updated_by_role: string;
  updated_at: string;
}

export async function listTeamEventRsvpsPostgresAsync(
  teamId: string,
  eventId?: string
): Promise<PostgresTeamEventRsvpRow[] | null> {
  const safeTeamId = sanitizeTenantId(teamId);
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!safeTeamId || (!txClient && !pool)) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    const cleanEventId = eventId ? String(eventId).trim() : '';
    const res = cleanEventId
      ? await runner.query<PostgresTeamEventRsvpRow>(
          `SELECT team_id, event_id, membership_id, status, travel_mode, note, updated_by_role, updated_at::text
           FROM thresh_team_event_rsvps
           WHERE team_id = $1 AND event_id = $2`,
          [safeTeamId, cleanEventId]
        )
      : await runner.query<PostgresTeamEventRsvpRow>(
          `SELECT team_id, event_id, membership_id, status, travel_mode, note, updated_by_role, updated_at::text
           FROM thresh_team_event_rsvps
           WHERE team_id = $1`,
          [safeTeamId]
        );
    return res.rows;
  } catch (err: unknown) {
    warnServerFallback('team-rsvps:postgres-list', err);
    if (txClient) throw err;
    return null;
  }
}

export async function upsertTeamEventRsvpPostgresAsync(params: {
  teamId: string;
  eventId: string;
  membershipId: string;
  status: string;
  travelMode?: string;
  note?: string;
  updatedByRole: string;
  updatedBySid?: string;
  updatedAt: string;
}): Promise<boolean | null> {
  const safeTeamId = sanitizeTenantId(params.teamId);
  const cleanEventId = String(params.eventId || '').trim();
  const cleanMemId = String(params.membershipId || '').trim();
  if (!safeTeamId || !cleanEventId || !cleanMemId) return null;
  const txClient = getActivePgTxClient();
  const pool = getPostgresPool();
  if (!txClient && !pool) return null;
  try {
    if (!txClient && pool) {
      await ensurePostgresVaultSchema(pool);
    }
    const runner = txClient || pool!;
    await runner.query(
      `INSERT INTO thresh_team_event_rsvps
         (team_id, event_id, membership_id, status, travel_mode, note, updated_by_role, updated_by_sid, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
       ON CONFLICT (team_id, event_id, membership_id)
       DO UPDATE SET
         status = EXCLUDED.status,
         travel_mode = EXCLUDED.travel_mode,
         note = EXCLUDED.note,
         updated_by_role = EXCLUDED.updated_by_role,
         updated_by_sid = EXCLUDED.updated_by_sid,
         updated_at = EXCLUDED.updated_at`,
      [
        safeTeamId,
        cleanEventId,
        cleanMemId,
        params.status,
        params.travelMode || null,
        params.note || null,
        params.updatedByRole,
        params.updatedBySid || null,
        params.updatedAt,
      ]
    );
    return true;
  } catch (err: unknown) {
    warnServerFallback('team-rsvps:postgres-upsert', err);
    if (txClient) throw err;
    return null;
  }
}
