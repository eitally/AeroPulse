import { isNativeCapacitorApp } from '../nativeMobileBridge.ts';

export interface SyncOutboxRecord {
  id: string;
  kind: 'attendance' | 'stopwatch_split' | 'team_chat' | 'health_biometrics';
  clientKey: string;
  payloadJson: string;
  createdAt: string;
}

export interface TelemetryPersistenceDriver {
  readonly name: 'dexie' | 'capacitor-sqlite';
  isAvailable: () => Promise<boolean>;
  saveJsonRecord: (table: string, key: string, value: unknown) => Promise<void>;
  loadJsonRecord: <T>(table: string, key: string) => Promise<T | null>;
  enqueueSyncOutbox: (entry: SyncOutboxRecord) => Promise<void>;
  listPendingSyncOutbox: () => Promise<SyncOutboxRecord[]>;
  markSyncOutboxFlushed: (id: string) => Promise<void>;
  clearAllUserData: () => Promise<void>;
}

interface CapacitorSqlitePluginLike {
  createConnection?: (opts: {
    database: string;
    encrypted?: boolean;
    mode?: string;
    version?: number;
    readonly?: boolean;
  }) => Promise<void>;
  open?: (opts: { database: string; readonly?: boolean }) => Promise<void>;
  execute?: (opts: { database: string; statements: string }) => Promise<void>;
  run?: (opts: { database: string; statement: string; values?: unknown[] }) => Promise<void>;
  query?: (opts: {
    database: string;
    statement: string;
    values?: unknown[];
  }) => Promise<{ values?: Array<Record<string, unknown>> }>;
}

const SQLITE_DB_NAME = 'meetready_telemetry_v1';
const DEXIE_FALLBACK_PREFIX = 'meetready_driver_kv:';
const DEXIE_OUTBOX_KEY = 'meetready_driver_sync_outbox';

function getSqlitePlugin(): CapacitorSqlitePluginLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: { Plugins?: { CapacitorSQLite?: CapacitorSqlitePluginLike } };
  };
  return win.Capacitor?.Plugins?.CapacitorSQLite || null;
}

export class CapacitorSqliteDriver implements TelemetryPersistenceDriver {
  readonly name = 'capacitor-sqlite' as const;
  private initialized = false;

  private async ensureReady(): Promise<CapacitorSqlitePluginLike> {
    const sqlite = getSqlitePlugin();
    if (!sqlite?.open || !sqlite?.execute || !sqlite?.run || !sqlite?.query) {
      throw new Error('CapacitorSQLite plugin unavailable');
    }
    if (!this.initialized) {
      await sqlite.createConnection?.({
        database: SQLITE_DB_NAME,
        encrypted: false,
        mode: 'no-encryption',
        version: 1,
        readonly: false,
      });
      await sqlite.open({ database: SQLITE_DB_NAME, readonly: false });
      await sqlite.execute({
        database: SQLITE_DB_NAME,
        statements: `
          CREATE TABLE IF NOT EXISTS kv_records (
            table_name TEXT NOT NULL,
            record_key TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (table_name, record_key)
          );
          CREATE TABLE IF NOT EXISTS sync_outbox (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            client_key TEXT NOT NULL UNIQUE,
            payload_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
        `,
      });
      this.initialized = true;
    }
    return sqlite;
  }

  async isAvailable(): Promise<boolean> {
    if (!isNativeCapacitorApp()) return false;
    const sqlite = getSqlitePlugin();
    return Boolean(sqlite?.open && sqlite?.execute && sqlite?.run && sqlite?.query);
  }

  async saveJsonRecord(table: string, key: string, value: unknown): Promise<void> {
    const sqlite = await this.ensureReady();
    await sqlite.run!({
      database: SQLITE_DB_NAME,
      statement: `
        INSERT INTO kv_records (table_name, record_key, payload_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(table_name, record_key) DO UPDATE SET
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at;
      `,
      values: [table, key, JSON.stringify(value), new Date().toISOString()],
    });
  }

  async loadJsonRecord<T>(table: string, key: string): Promise<T | null> {
    const sqlite = await this.ensureReady();
    const res = await sqlite.query!({
      database: SQLITE_DB_NAME,
      statement:
        'SELECT payload_json FROM kv_records WHERE table_name = ? AND record_key = ? LIMIT 1;',
      values: [table, key],
    });
    const raw = res?.values?.[0]?.payload_json;
    if (typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async enqueueSyncOutbox(entry: SyncOutboxRecord): Promise<void> {
    const sqlite = await this.ensureReady();
    await sqlite.run!({
      database: SQLITE_DB_NAME,
      statement: `
        INSERT OR IGNORE INTO sync_outbox (id, kind, client_key, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?);
      `,
      values: [entry.id, entry.kind, entry.clientKey, entry.payloadJson, entry.createdAt],
    });
  }

  async listPendingSyncOutbox(): Promise<SyncOutboxRecord[]> {
    const sqlite = await this.ensureReady();
    const res = await sqlite.query!({
      database: SQLITE_DB_NAME,
      statement:
        'SELECT id, kind, client_key, payload_json, created_at FROM sync_outbox ORDER BY created_at ASC;',
    });
    return (res?.values || []).map((row) => ({
      id: String(row.id || ''),
      kind: (String(row.kind || 'stopwatch_split') as SyncOutboxRecord['kind']),
      clientKey: String(row.client_key || ''),
      payloadJson: String(row.payload_json || '{}'),
      createdAt: String(row.created_at || ''),
    }));
  }

  async markSyncOutboxFlushed(id: string): Promise<void> {
    const sqlite = await this.ensureReady();
    await sqlite.run!({
      database: SQLITE_DB_NAME,
      statement: 'DELETE FROM sync_outbox WHERE id = ?;',
      values: [id],
    });
  }

  async clearAllUserData(): Promise<void> {
    const sqlite = await this.ensureReady();
    await sqlite.execute!({
      database: SQLITE_DB_NAME,
      statements: 'DELETE FROM kv_records; DELETE FROM sync_outbox;',
    });
  }
}

export class DexieFallbackDriver implements TelemetryPersistenceDriver {
  readonly name = 'dexie' as const;
  private memoryKv = new Map<string, string>();
  private memoryOutbox: SyncOutboxRecord[] = [];

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async saveJsonRecord(table: string, key: string, value: unknown): Promise<void> {
    const serialized = JSON.stringify(value);
    this.memoryKv.set(`${table}:${key}`, serialized);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`${DEXIE_FALLBACK_PREFIX}${table}:${key}`, serialized);
      } catch {
        // ignore quota errors
      }
    }
  }

  async loadJsonRecord<T>(table: string, key: string): Promise<T | null> {
    const mem = this.memoryKv.get(`${table}:${key}`);
    const raw =
      mem ??
      (typeof localStorage !== 'undefined'
        ? localStorage.getItem(`${DEXIE_FALLBACK_PREFIX}${table}:${key}`)
        : null);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async enqueueSyncOutbox(entry: SyncOutboxRecord): Promise<void> {
    const current = await this.listPendingSyncOutbox();
    if (current.some((e) => e.clientKey === entry.clientKey)) return;
    const next = [...current, entry];
    this.memoryOutbox = next;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DEXIE_OUTBOX_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  }

  async listPendingSyncOutbox(): Promise<SyncOutboxRecord[]> {
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(DEXIE_OUTBOX_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SyncOutboxRecord[];
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
    }
    return this.memoryOutbox;
  }

  async markSyncOutboxFlushed(id: string): Promise<void> {
    const current = await this.listPendingSyncOutbox();
    const next = current.filter((e) => e.id !== id);
    this.memoryOutbox = next;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DEXIE_OUTBOX_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  }

  async clearAllUserData(): Promise<void> {
    this.memoryKv.clear();
    this.memoryOutbox = [];
    if (typeof localStorage !== 'undefined') {
      try {
        const toDelete: string[] = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && (k.startsWith(DEXIE_FALLBACK_PREFIX) || k === DEXIE_OUTBOX_KEY)) {
            toDelete.push(k);
          }
        }
        toDelete.forEach((k) => localStorage.removeItem(k));
      } catch {
        // ignore
      }
    }
  }
}

export async function getActivePersistenceDriver(): Promise<TelemetryPersistenceDriver> {
  const sqliteDriver = new CapacitorSqliteDriver();
  if (await sqliteDriver.isAvailable()) {
    return sqliteDriver;
  }
  return new DexieFallbackDriver();
}
