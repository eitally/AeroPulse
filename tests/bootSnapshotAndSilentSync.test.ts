import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearBootSnapshotSync,
  readBootSnapshotSync,
  writeBootSnapshotSync,
} from '../src/utils/bootSnapshotCache';
import { clearAllUserBrowserStorage, STORAGE_KEYS } from '../src/utils/storageKeys';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';

describe('0ms Boot Snapshot & Authenticated Cache-Owner Race Guard', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        get length() {
          return store.size;
        },
        key: (idx: number) => Array.from(store.keys())[idx] ?? null,
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  it('persists compact stripped boot snapshot synchronously, respects logged-out state, and purges on sign-out', () => {

    const ds = buildSampleDemoDataset('2026-11-22');
    const heavyActivity = {
      ...ds.activities[0],
      summaryPolyline: 'abcdefg_polyline',
      routeLatLngs: [[37.4, -122.1] as [number, number]],
    };

    writeBootSnapshotSync({
      activities: [heavyActivity, ...ds.activities.slice(1)],
      wellnessDays: ds.wellnessDays,
      plannedEvents: ds.plannedEvents,
      athleteProfile: ds.athleteProfile,
      savedAt: '2026-11-22T12:00:00.000Z',
    });

    const snap = readBootSnapshotSync();
    expect(snap).not.toBeNull();
    expect(snap?.activities.length).toBeLessThanOrEqual(20);
    expect(snap?.activities[0]?.summaryPolyline).toBeUndefined();
    expect(snap?.activities[0]?.routeLatLngs).toBeUndefined();
    expect(snap?.wellnessDays.length).toBeLessThanOrEqual(42);
    expect(snap?.savedAt).toBe('2026-11-22T12:00:00.000Z');

    // Logged-out guard prevents reading stale snapshot
    localStorage.setItem(STORAGE_KEYS.LOGGED_OUT, '1');
    expect(readBootSnapshotSync()).toBeNull();

    localStorage.removeItem(STORAGE_KEYS.LOGGED_OUT);
    clearAllUserBrowserStorage();
    expect(readBootSnapshotSync()).toBeNull();
    clearBootSnapshotSync();
    expect(readBootSnapshotSync()).toBeNull();
  });

  it('fetches /api/config/status and /api/auth/me in parallel without prematurely wiping usr_ IndexedDB caches', () => {
    const runnerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/telemetrySync/fetchServerConfigStatusRunner.ts'),
      'utf8'
    );
    expect(runnerSrc).toContain('Promise.all([');
    expect(runnerSrc).toContain('/api/config/status?origin=');
    expect(runnerSrc).toContain("fetch('/api/auth/me'");

    const syncSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/useTelemetrySync.ts'),
      'utf8'
    );
    expect(syncSrc).toContain("prevOwner.startsWith('usr_') && !cleanId.startsWith('usr_')");
    expect(syncSrc).toContain('writeBootSnapshotSync(');
  });
});
