let cachedStorePromise: Promise<typeof import('./workoutStore')> | null = null;

/**
 * Lazily loads the Dexie-backed IndexedDB workout store so `vendor-dexie` (~33 KB gzip)
 * stays out of the critical initial HTML/JS boot payload while remaining precached offline.
 */
export function loadWorkoutStore(): Promise<typeof import('./workoutStore')> {
  if (!cachedStorePromise) {
    cachedStorePromise = import('./workoutStore');
  }
  return cachedStorePromise;
}
