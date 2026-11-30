import Dexie, { type Table } from 'dexie';
import type { SavedStopwatchEntry } from '../components/TracksideStopwatchView';
import type {
  ConnectedAthleteRecord,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../types';
import { STORAGE_KEYS } from './storageKeys';

export const MAX_OUTBOX_ATTEMPTS = 8;
const PERMANENT_ERROR_STATUSES = new Set([400, 403, 404, 422]);

class MeetReadyStopwatchOutboxDatabase extends Dexie {
  batches!: Table<StopwatchOutboxBatch, string>;
  deadLetter!: Table<StopwatchDeadLetterBatch, string>;

  constructor() {
    super('MeetReadyStopwatchOutboxDB');
    this.version(1).stores({
      batches: 'batchId, teamId, createdAt',
      deadLetter: 'batchId, teamId, failedAt',
    });
  }
}

let cachedStopwatchOutboxDb: MeetReadyStopwatchOutboxDatabase | null = null;
let pendingStopwatchDexieOp: Promise<void> = Promise.resolve();
let memoryStopwatchShadow: Map<string, StopwatchOutboxBatch> | null = null;
let lastStopwatchLocalStorageWriteFailed = false;
let memoryDeadLetterShadow: Map<string, StopwatchDeadLetterBatch> | null = null;
let lastDeadLetterLocalStorageWriteFailed = false;

function getStopwatchOutboxDb(): MeetReadyStopwatchOutboxDatabase | null {
  if (typeof indexedDB === 'undefined') return null;
  try {
    if (!cachedStopwatchOutboxDb) {
      cachedStopwatchOutboxDb = new MeetReadyStopwatchOutboxDatabase();
    }
    return cachedStopwatchOutboxDb;
  } catch {
    return null;
  }
}

function enqueueStopwatchDexieOp(
  op: (db: MeetReadyStopwatchOutboxDatabase) => Promise<void>
): Promise<void> {
  const db = getStopwatchOutboxDb();
  if (!db) return Promise.resolve();
  const next = pendingStopwatchDexieOp
    .catch(() => {})
    .then(async () => {
      try {
        await op(db);
      } catch {
        // Private browsing or unavailable IndexedDB falls back safely to localStorage/memory shadow
      }
    });
  pendingStopwatchDexieOp = next;
  return next;
}

function isValidStopwatchOutboxBatch(b: unknown): b is StopwatchOutboxBatch {
  if (!b || typeof b !== 'object') return false;
  const rec = b as Partial<StopwatchOutboxBatch>;
  return Boolean(
    typeof rec.batchId === 'string' &&
      rec.batchId.length > 0 &&
      typeof rec.teamId === 'string' &&
      rec.teamId.length > 0 &&
      Array.isArray(rec.entries)
  );
}

function isValidDeadLetterBatch(b: unknown): b is StopwatchDeadLetterBatch {
  return isValidStopwatchOutboxBatch(b) && typeof (b as Partial<StopwatchDeadLetterBatch>).reason === 'string';
}

function writeStopwatchOutboxLocalStorage(batches: StopwatchOutboxBatch[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (batches.length === 0) {
      localStorage.removeItem(STORAGE_KEYS.STOPWATCH_OUTBOX);
    } else {
      localStorage.setItem(STORAGE_KEYS.STOPWATCH_OUTBOX, JSON.stringify(batches));
    }
    lastStopwatchLocalStorageWriteFailed = false;
  } catch {
    // QuotaExceededError: preserve batches in memory shadow + Dexie mirror
    lastStopwatchLocalStorageWriteFailed = true;
  }
}

function writeDeadLetterLocalStorage(batches: StopwatchDeadLetterBatch[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (batches.length === 0) {
      localStorage.removeItem(STORAGE_KEYS.STOPWATCH_OUTBOX_DEAD_LETTER);
    } else {
      localStorage.setItem(
        STORAGE_KEYS.STOPWATCH_OUTBOX_DEAD_LETTER,
        JSON.stringify(batches.slice(0, 50))
      );
    }
    lastDeadLetterLocalStorageWriteFailed = false;
  } catch {
    lastDeadLetterLocalStorageWriteFailed = true;
  }
}

export interface WalkOnStopwatchEntry {
  runnerId: string;
  runnerName: string;
  activity: UnifiedActivity;
  savedAt: string;
}

export interface StopwatchOutboxBatch {
  batchId: string;
  teamId: string;
  entries: Array<{ membershipId: string; activity: UnifiedActivity }>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface StopwatchDeadLetterBatch extends StopwatchOutboxBatch {
  failedAt: string;
  status?: number;
  reason: string;
}

export interface PersistStopwatchResult {
  ok: boolean;
  team: TeamSummaryWithRole | null;
  status: number | null;
  error?: string;
  permanentFailure: boolean;
}

export interface StopwatchSaveResult {
  savedCount: number;
  selfCount: number;
  rosterCount: number;
  teamCount: number;
  walkOnCount: number;
  pendingTeamCount: number;
  skippedReadOnlyNames: string[];
  syncStatus: 'SYNCED' | 'PENDING_OFFLINE' | 'LOCAL_ONLY';
}

export interface StopwatchOutboxFlushResult {
  syncedBatches: number;
  syncedEntries: number;
  remainingBatches: number;
  remainingEntries: number;
  deadLetteredBatches?: number;
}

export interface PartitionedStopwatchSave {
  selfActs: UnifiedActivity[];
  rosterByRunnerId: Map<string, UnifiedActivity[]>;
  teamApiEntries: Array<{ membershipId: string; activity: UnifiedActivity }>;
  walkOnEntries: Array<{ runnerId: string; runnerName: string; activity: UnifiedActivity }>;
  skippedReadOnlyNames: string[];
  savedCount: number;
}

export interface PartitionStopwatchOptions {
  isTeamCoach?: boolean;
  activeTeamMembershipIds?: ReadonlySet<string>;
}

function emitOutboxUpdatedEvent(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('thresh:stopwatch-outbox-updated'));
    } catch {
      // ignore
    }
  }
}

export function partitionSavedStopwatchEntries(
  entries: SavedStopwatchEntry[],
  combinedRoster: ConnectedAthleteRecord[],
  options?: PartitionStopwatchOptions
): PartitionedStopwatchSave {
  const selfActs: UnifiedActivity[] = [];
  const rosterByRunnerId = new Map<string, UnifiedActivity[]>();
  const teamApiEntries: Array<{ membershipId: string; activity: UnifiedActivity }> = [];
  const walkOnEntries: Array<{ runnerId: string; runnerName: string; activity: UnifiedActivity }> = [];
  const skippedReadOnlyNames: string[] = [];
  const rosterLookup = new Map(combinedRoster.map((a) => [a.id, a]));
  let savedCount = 0;

  for (const entry of entries || []) {
    if (!entry || !entry.activity) continue;
    if (entry.runnerId === 'SELF') {
      selfActs.push(entry.activity);
      savedCount += 1;
      continue;
    }

    const match = rosterLookup.get(entry.runnerId);
    if (entry.runnerId.startsWith('team-mem-')) {
      const membershipId = entry.runnerId.slice('team-mem-'.length);
      const canCoachWrite =
        (match && match.role === 'COACH_EDIT') ||
        Boolean(
          options?.isTeamCoach &&
            (!options.activeTeamMembershipIds ||
              options.activeTeamMembershipIds.has(membershipId))
        );
      if (canCoachWrite) {
        const list = rosterByRunnerId.get(entry.runnerId) || [];
        list.push(entry.activity);
        rosterByRunnerId.set(entry.runnerId, list);
        teamApiEntries.push({
          membershipId,
          activity: entry.activity,
        });
        savedCount += 1;
      } else {
        skippedReadOnlyNames.push(entry.runnerName || match?.name || entry.runnerId);
      }
      continue;
    }

    if (match) {
      if (match.role === 'COACH_EDIT') {
        const list = rosterByRunnerId.get(entry.runnerId) || [];
        list.push(entry.activity);
        rosterByRunnerId.set(entry.runnerId, list);
        savedCount += 1;
      } else {
        skippedReadOnlyNames.push(entry.runnerName || match.name);
      }
      continue;
    }

    // Walk-on runners are persisted strictly to the dedicated Walk-On log,
    // never colliding with or polluting the coach's own `'SELF'` activity stream.
    walkOnEntries.push({
      runnerId: entry.runnerId,
      runnerName: entry.runnerName || 'Walk-On Runner',
      activity: entry.activity,
    });
    savedCount += 1;
  }

  return {
    selfActs,
    rosterByRunnerId,
    teamApiEntries,
    walkOnEntries,
    skippedReadOnlyNames,
    savedCount,
  };
}

export function loadStopwatchOutbox(): StopwatchOutboxBatch[] {
  let lsItems: StopwatchOutboxBatch[] | null = null;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STOPWATCH_OUTBOX);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          lsItems = parsed.filter(isValidStopwatchOutboxBatch);
        } else {
          lsItems = [];
        }
      } else {
        lsItems = [];
      }
    } catch {
      lsItems = null;
    }
  }

  if (lsItems && lsItems.length > 0) {
    if (lastStopwatchLocalStorageWriteFailed && memoryStopwatchShadow && memoryStopwatchShadow.size > 0) {
      const byId = new Map<string, StopwatchOutboxBatch>();
      for (const b of lsItems) byId.set(b.batchId, b);
      for (const b of memoryStopwatchShadow.values()) byId.set(b.batchId, b);
      return Array.from(byId.values()).sort((a, b) =>
        String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      );
    }
    return lsItems;
  }

  if (
    (lastStopwatchLocalStorageWriteFailed || lsItems === null) &&
    memoryStopwatchShadow &&
    memoryStopwatchShadow.size > 0
  ) {
    return Array.from(memoryStopwatchShadow.values()).sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
  }

  memoryStopwatchShadow = null;
  return [];
}

export function saveStopwatchOutbox(batches: StopwatchOutboxBatch[]): void {
  memoryStopwatchShadow = batches.length > 0 ? new Map(batches.map((b) => [b.batchId, b])) : null;
  writeStopwatchOutboxLocalStorage(batches);
  void enqueueStopwatchDexieOp(async (db) => {
    await db.transaction('rw', db.batches, async () => {
      const keepIds = new Set(batches.map((b) => b.batchId));
      const existingKeys = await db.batches.toCollection().primaryKeys();
      const staleKeys = existingKeys.filter((k) => !keepIds.has(k));
      if (staleKeys.length > 0) {
        await db.batches.bulkDelete(staleKeys);
      }
      if (batches.length > 0) {
        await db.batches.bulkPut(batches);
      }
    });
  });
  emitOutboxUpdatedEvent();
}

export async function hydrateStopwatchOutboxFromDexie(): Promise<StopwatchOutboxBatch[]> {
  await pendingStopwatchDexieOp;
  const localItems = loadStopwatchOutbox();
  const db = getStopwatchOutboxDb();
  if (!db) return localItems;
  try {
    const dexieItems = (await db.batches.toArray()).filter(isValidStopwatchOutboxBatch);
    if (dexieItems.length === 0) return localItems;
    const byId = new Map<string, StopwatchOutboxBatch>();
    for (const item of dexieItems) byId.set(item.batchId, item);
    for (const item of localItems) byId.set(item.batchId, item);
    const merged = Array.from(byId.values()).sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
    memoryStopwatchShadow = new Map(merged.map((b) => [b.batchId, b]));
    writeStopwatchOutboxLocalStorage(merged);
    return merged;
  } catch {
    return localItems;
  }
}

export function listDeadLetterStopwatchBatches(): StopwatchDeadLetterBatch[] {
  let lsItems: StopwatchDeadLetterBatch[] | null = null;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STOPWATCH_OUTBOX_DEAD_LETTER);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          lsItems = parsed.filter(isValidDeadLetterBatch);
        } else {
          lsItems = [];
        }
      } else {
        lsItems = [];
      }
    } catch {
      lsItems = null;
    }
  }

  if (lsItems && lsItems.length > 0) {
    if (lastDeadLetterLocalStorageWriteFailed && memoryDeadLetterShadow && memoryDeadLetterShadow.size > 0) {
      const byId = new Map<string, StopwatchDeadLetterBatch>();
      for (const b of lsItems) byId.set(b.batchId, b);
      for (const b of memoryDeadLetterShadow.values()) byId.set(b.batchId, b);
      return Array.from(byId.values());
    }
    return lsItems;
  }

  if (
    (lastDeadLetterLocalStorageWriteFailed || lsItems === null) &&
    memoryDeadLetterShadow &&
    memoryDeadLetterShadow.size > 0
  ) {
    return Array.from(memoryDeadLetterShadow.values());
  }

  memoryDeadLetterShadow = null;
  return [];
}

function saveDeadLetterStopwatchBatches(batches: StopwatchDeadLetterBatch[]): void {
  const capped = batches.slice(0, 50);
  memoryDeadLetterShadow = capped.length > 0 ? new Map(capped.map((b) => [b.batchId, b])) : null;
  writeDeadLetterLocalStorage(capped);
  void enqueueStopwatchDexieOp(async (db) => {
    await db.transaction('rw', db.deadLetter, async () => {
      const keepIds = new Set(capped.map((b) => b.batchId));
      const existingKeys = await db.deadLetter.toCollection().primaryKeys();
      const staleKeys = existingKeys.filter((k) => !keepIds.has(k));
      if (staleKeys.length > 0) {
        await db.deadLetter.bulkDelete(staleKeys);
      }
      if (capped.length > 0) {
        await db.deadLetter.bulkPut(capped);
      }
    });
  });
  emitOutboxUpdatedEvent();
}

export function moveStopwatchBatchToDeadLetter(
  batch: StopwatchOutboxBatch,
  reason: string,
  status?: number
): void {
  const existing = listDeadLetterStopwatchBatches().filter(
    (item) => item.batchId !== batch.batchId
  );
  const deadLetterItem: StopwatchDeadLetterBatch = {
    ...batch,
    failedAt: new Date().toISOString(),
    reason,
    ...(typeof status === 'number' ? { status } : {}),
  };
  saveDeadLetterStopwatchBatches([deadLetterItem, ...existing]);
  removeStopwatchOutboxBatch(batch.batchId);
}

export function dismissDeadLetterStopwatchBatch(batchId: string): void {
  const remaining = listDeadLetterStopwatchBatches().filter((b) => b.batchId !== batchId);
  saveDeadLetterStopwatchBatches(remaining);
}

export function enqueueStopwatchOutboxBatch(
  teamId: string,
  entries: Array<{ membershipId: string; activity: UnifiedActivity }>
): StopwatchOutboxBatch | null {
  if (!teamId || !Array.isArray(entries) || entries.length === 0) return null;
  const batch: StopwatchOutboxBatch = {
    batchId: `swb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    teamId,
    entries,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  const next = [...loadStopwatchOutbox(), batch];
  memoryStopwatchShadow = new Map(next.map((b) => [b.batchId, b]));
  writeStopwatchOutboxLocalStorage(next);
  // Atomic Dexie put ensures previously queued Dexie batches are never wiped under localStorage quota pressure
  void enqueueStopwatchDexieOp(async (db) => {
    await db.batches.put(batch);
  });
  emitOutboxUpdatedEvent();
  return batch;
}

export async function removeStopwatchOutboxBatchAsync(batchId: string): Promise<void> {
  const remaining = loadStopwatchOutbox().filter((b) => b.batchId !== batchId);
  memoryStopwatchShadow = remaining.length > 0 ? new Map(remaining.map((b) => [b.batchId, b])) : null;
  writeStopwatchOutboxLocalStorage(remaining);
  await enqueueStopwatchDexieOp(async (db) => {
    await db.batches.delete(batchId);
  });
  emitOutboxUpdatedEvent();
}

export function removeStopwatchOutboxBatch(batchId: string): void {
  void removeStopwatchOutboxBatchAsync(batchId);
}

export function countPendingStopwatchOutboxEntries(teamId?: string): number {
  return loadStopwatchOutbox()
    .filter((b) => !teamId || b.teamId === teamId)
    .reduce((sum, b) => sum + b.entries.length, 0);
}

export function overlayPendingStopwatchOutboxOnTeams(
  teams: TeamSummaryWithRole[]
): TeamSummaryWithRole[] {
  if (!Array.isArray(teams) || teams.length === 0) return teams;
  const outbox = loadStopwatchOutbox();
  if (outbox.length === 0) return teams;

  const pendingByTeam = new Map<string, Map<string, UnifiedActivity[]>>();
  for (const batch of outbox) {
    let memMap = pendingByTeam.get(batch.teamId);
    if (!memMap) {
      memMap = new Map<string, UnifiedActivity[]>();
      pendingByTeam.set(batch.teamId, memMap);
    }
    for (const item of batch.entries) {
      if (!item?.membershipId || !item?.activity?.id) continue;
      const list = memMap.get(item.membershipId) || [];
      list.push(item.activity);
      memMap.set(item.membershipId, list);
    }
  }

  return teams.map((team) => {
    const memMap = pendingByTeam.get(team.brand.teamId);
    if (!memMap || memMap.size === 0) return team;
    return {
      ...team,
      memberships: team.memberships.map((m) => {
        const pendingActs = memMap.get(m.membershipId);
        if (!pendingActs || pendingActs.length === 0) return m;
        const pendingIds = new Set(pendingActs.map((a) => a.id));
        const existingRecorded = Array.isArray(m.coachRecordedActivities)
          ? m.coachRecordedActivities.filter((a) => !pendingIds.has(a.id))
          : [];
        return {
          ...m,
          coachRecordedActivities: [...pendingActs, ...existingRecorded].slice(0, 50),
        };
      }),
    };
  });
}

export function loadWalkOnStopwatchEntriesLocal(): WalkOnStopwatchEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.WALKON_STOPWATCH_LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistWalkOnStopwatchEntriesLocal(
  entries: Array<{ runnerId: string; runnerName: string; activity: UnifiedActivity }>
): WalkOnStopwatchEntry[] {
  if (!Array.isArray(entries) || entries.length === 0) return loadWalkOnStopwatchEntriesLocal();
  const savedAt = new Date().toISOString();
  const incomingIds = new Set(entries.map((e) => e.activity.id));
  const existing = loadWalkOnStopwatchEntriesLocal().filter(
    (item) => item?.activity?.id && !incomingIds.has(item.activity.id)
  );
  const next: WalkOnStopwatchEntry[] = [
    ...entries.map((e) => ({
      runnerId: e.runnerId,
      runnerName: e.runnerName,
      activity: e.activity,
      savedAt,
    })),
    ...existing,
  ].slice(0, 100);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEYS.WALKON_STOPWATCH_LOGS, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export async function persistCoachStopwatchActivitiesToServer(
  teamId: string,
  entries: Array<{ membershipId: string; activity: UnifiedActivity }>
): Promise<PersistStopwatchResult> {
  if (!teamId || entries.length === 0 || typeof fetch !== 'function') {
    return {
      ok: false,
      team: null,
      status: null,
      error: 'Missing team or entries',
      permanentFailure: true,
    };
  }

  try {
    const res = await fetch(
      `/api/teams/${encodeURIComponent(teamId)}/stopwatch-activities`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ entries }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      team?: TeamSummaryWithRole;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        team: null,
        status: res.status,
        error: data?.error || `HTTP ${res.status}`,
        permanentFailure: PERMANENT_ERROR_STATUSES.has(res.status),
      };
    }
    if (data.ok && data.team) {
      return { ok: true, team: data.team, status: res.status, permanentFailure: false };
    }
    return {
      ok: false,
      team: null,
      status: res.status,
      error: data?.error || 'Invalid server response',
      permanentFailure: false,
    };
  } catch (err) {
    return {
      ok: false,
      team: null,
      status: null,
      error: err instanceof Error ? err.message : 'Network failure',
      permanentFailure: false,
    };
  }
}

let inFlightOutboxFlush: Promise<StopwatchOutboxFlushResult> | null = null;

/**
 * Flushes pending offline stopwatch team split batches in FIFO order whenever the network is reachable.
 * Permanent 4xx poison pills (400/403/404/422) and batches exceeding MAX_OUTBOX_ATTEMPTS are moved
 * to dead-letter storage so valid batches queued behind them flush immediately.
 */
export async function flushStopwatchOutbox(
  onTeamUpdated?: (team: TeamSummaryWithRole) => void
): Promise<StopwatchOutboxFlushResult> {
  if (inFlightOutboxFlush) {
    return inFlightOutboxFlush;
  }

  inFlightOutboxFlush = (async () => {
    const initialOutbox = await hydrateStopwatchOutboxFromDexie();
    if (initialOutbox.length === 0) {
      return {
        syncedBatches: 0,
        syncedEntries: 0,
        remainingBatches: 0,
        remainingEntries: 0,
        deadLetteredBatches: 0,
      };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const remainingEntries = initialOutbox.reduce((s, b) => s + b.entries.length, 0);
      return {
        syncedBatches: 0,
        syncedEntries: 0,
        remainingBatches: initialOutbox.length,
        remainingEntries,
        deadLetteredBatches: 0,
      };
    }

    let syncedBatches = 0;
    let syncedEntries = 0;
    let deadLetteredBatches = 0;

    for (const batch of initialOutbox) {
      if ((batch.attempts || 0) >= MAX_OUTBOX_ATTEMPTS) {
        moveStopwatchBatchToDeadLetter(
          batch,
          batch.lastError || `Exhausted ${MAX_OUTBOX_ATTEMPTS} sync attempts`
        );
        await pendingStopwatchDexieOp;
        deadLetteredBatches += 1;
        continue;
      }

      const result = await persistCoachStopwatchActivitiesToServer(batch.teamId, batch.entries);
      if (result.ok && result.team) {
        syncedBatches += 1;
        syncedEntries += batch.entries.length;
        await removeStopwatchOutboxBatchAsync(batch.batchId);
        onTeamUpdated?.(result.team);
      } else if (result.permanentFailure) {
        const nextAttempts = (batch.attempts || 0) + 1;
        const reason = result.error || `HTTP ${result.status ?? 'error'}`;
        moveStopwatchBatchToDeadLetter(
          { ...batch, attempts: nextAttempts, lastError: reason },
          reason,
          result.status ?? undefined
        );
        await pendingStopwatchDexieOp;
        deadLetteredBatches += 1;
      } else {
        const nextAttempts = (batch.attempts || 0) + 1;
        const reason = result.error || 'Pending network sync';
        if (nextAttempts >= MAX_OUTBOX_ATTEMPTS) {
          moveStopwatchBatchToDeadLetter(
            { ...batch, attempts: nextAttempts, lastError: reason },
            `Exhausted ${MAX_OUTBOX_ATTEMPTS} attempts (${reason})`,
            result.status ?? undefined
          );
          await pendingStopwatchDexieOp;
          deadLetteredBatches += 1;
        } else {
          const updatedBatch: StopwatchOutboxBatch = {
            ...batch,
            attempts: nextAttempts,
            lastError: reason,
          };
          const latestOutbox = loadStopwatchOutbox().map((b) =>
            b.batchId === batch.batchId ? updatedBatch : b
          );
          memoryStopwatchShadow = new Map(latestOutbox.map((b) => [b.batchId, b]));
          writeStopwatchOutboxLocalStorage(latestOutbox);
          await enqueueStopwatchDexieOp(async (db) => {
            await db.batches.put(updatedBatch);
          });
          emitOutboxUpdatedEvent();
        }
      }
    }

    const finalOutbox = await hydrateStopwatchOutboxFromDexie();
    return {
      syncedBatches,
      syncedEntries,
      remainingBatches: finalOutbox.length,
      remainingEntries: finalOutbox.reduce((s, b) => s + b.entries.length, 0),
      deadLetteredBatches,
    };
  })().finally(() => {
    inFlightOutboxFlush = null;
  });

  return inFlightOutboxFlush;
}
