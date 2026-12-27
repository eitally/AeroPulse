import { isNativeCapacitorApp } from './nativeMobileBridge.ts';

interface PluginListenerHandle {
  remove: () => Promise<void> | void;
}

export interface AppleNativeSignInResult {
  identityToken: string;
  authorizationCode?: string;
  userIdentifier?: string;
  email?: string;
  fullName?: string;
}

export interface NativeTracksideSessionPayload {
  sessionId: string;
  title: string;
  sessionType: 'WORKOUT' | 'RACE';
  startedAtEpochMs: number;
  activeRestEndsAtEpochMs?: number | null;
  lastSplitLabel?: string;
  runnerCount: number;
  isPaused: boolean;
}

export interface NativeTracksideActionEvent {
  action: 'CHUTE_TAP' | 'TOGGLE_PAUSE' | 'VOLUME_UP' | 'VOLUME_DOWN';
  source?: string;
  timestampMs?: number;
}

export interface NativeHealthWorkoutRecord {
  id: string;
  startDateIso: string;
  endDateIso: string;
  durationSecs: number;
  distanceMeters?: number;
  caloriesKcal?: number;
  workoutType?: string;
  sourceName?: string;
  sourceBundleId?: string;
  title?: string;
  isIndoor?: boolean;
  avgHr?: number;
  maxHr?: number;
  elevationGainMeters?: number;
}

export interface NativeBleDeviceInfo {
  deviceId: string;
  name?: string;
  rssi?: number;
  services?: string[];
}

export interface NativeBleTelemetryEvent {
  deviceId: string;
  heartRateBpm?: number;
  rrIntervalsMs?: number[];
  runningSpeedMps?: number;
  cadenceSpm?: number;
  powerWatts?: number;
  batteryPct?: number;
  timestampMs?: number;
}

interface MeetReadySecureAuthPlugin {
  get?: (opts: { key: string }) => Promise<{ value: string | null }>;
  set?: (opts: { key: string; value: string }) => Promise<void>;
  remove?: (opts: { key: string }) => Promise<void>;
  isAppleSignInAvailable?: () => Promise<{ available: boolean }>;
  signInWithApple?: (opts?: { nonce?: string }) => Promise<AppleNativeSignInResult>;
  openAuthSession?: (opts: { url: string; callbackScheme?: string }) => Promise<{ callbackUrl?: string }>;
}

interface MeetReadyTracksidePlugin {
  startSession?: (payload: NativeTracksideSessionPayload) => Promise<{ active: boolean }>;
  updateSession?: (payload: NativeTracksideSessionPayload) => Promise<{ active: boolean }>;
  stopSession?: () => Promise<void>;
  setVolumeButtonSplitsEnabled?: (opts: { enabled: boolean }) => Promise<void>;
  addListener?: (
    eventName: 'tracksideAction',
    listener: (ev: NativeTracksideActionEvent) => void
  ) => Promise<PluginListenerHandle> | PluginListenerHandle;
}

interface MeetReadyHealthPlugin {
  isAvailable?: () => Promise<{ available: boolean }>;
  requestAuthorization?: (opts: {
    read: string[];
    write?: string[];
  }) => Promise<{ granted: boolean }>;
  queryWorkouts?: (opts: { days: number }) => Promise<{ workouts?: NativeHealthWorkoutRecord[] }>;
  saveWorkout?: (opts: {
    title: string;
    startDateIso: string;
    endDateIso: string;
    distanceMeters?: number;
    caloriesKcal?: number;
  }) => Promise<{ saved: boolean; id?: string }>;
  enableBackgroundSync?: () => Promise<{ enabled: boolean }>;
  addListener?: (
    eventName: 'healthDataUpdated',
    listener: (ev: { sampleType?: string }) => void
  ) => Promise<PluginListenerHandle> | PluginListenerHandle;
}

interface MeetReadyBlePlugin {
  isAvailable?: () => Promise<{ available: boolean }>;
  startScan?: (opts?: { services?: string[] }) => Promise<{ scanning: boolean }>;
  stopScan?: () => Promise<void>;
  connect?: (opts: { deviceId: string }) => Promise<{ connected: boolean }>;
  disconnect?: (opts: { deviceId: string }) => Promise<void>;
  addListener?: (
    eventName: 'bleTelemetry' | 'bleDeviceFound',
    listener: (ev: NativeBleTelemetryEvent & NativeBleDeviceInfo) => void
  ) => Promise<PluginListenerHandle> | PluginListenerHandle;
}

interface HardwarePluginsMap {
  MeetReadySecureAuth?: MeetReadySecureAuthPlugin;
  MeetReadyTrackside?: MeetReadyTracksidePlugin;
  MeetReadyHealth?: MeetReadyHealthPlugin;
  MeetReadyBle?: MeetReadyBlePlugin;
}

function getHardwarePlugins(): HardwarePluginsMap {
  if (typeof window === 'undefined') return {};
  const win = window as unknown as { Capacitor?: { Plugins?: HardwarePluginsMap } };
  return win.Capacitor?.Plugins || {};
}

// ---------------------------------------------------------------------------
// 1. MeetReadySecureAuth
// ---------------------------------------------------------------------------

export async function secureAuthGetToken(key: string): Promise<string | null> {
  if (!isNativeCapacitorApp()) return null;
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.get) return null;
  try {
    const res = await plugin.get({ key });
    return res?.value ?? null;
  } catch {
    return null;
  }
}

export async function secureAuthSetToken(key: string, value: string): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.set) return false;
  try {
    await plugin.set({ key, value });
    return true;
  } catch {
    return false;
  }
}

export async function secureAuthClearToken(key: string): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.remove) return false;
  try {
    await plugin.remove({ key });
    return true;
  } catch {
    return false;
  }
}

export async function isNativeAppleSignInAvailable(): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.signInWithApple) return false;
  if (!plugin.isAppleSignInAvailable) return true;
  try {
    const res = await plugin.isAppleSignInAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function signInWithAppleNative(opts?: {
  nonce?: string;
}): Promise<AppleNativeSignInResult | null> {
  if (!isNativeCapacitorApp()) return null;
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.signInWithApple) return null;
  return plugin.signInWithApple(opts);
}

export async function openNativeSystemAuthSession(
  url: string,
  callbackScheme = 'meetready'
): Promise<{ handled: boolean; callbackUrl?: string }> {
  if (!isNativeCapacitorApp()) return { handled: false };
  const plugin = getHardwarePlugins().MeetReadySecureAuth;
  if (!plugin?.openAuthSession) return { handled: false };
  try {
    const res = await plugin.openAuthSession({ url, callbackScheme });
    return { handled: true, callbackUrl: res?.callbackUrl };
  } catch {
    return { handled: false };
  }
}

// ---------------------------------------------------------------------------
// 2. MeetReadyTrackside
// ---------------------------------------------------------------------------

export async function startNativeTracksideSession(
  payload: NativeTracksideSessionPayload
): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyTrackside;
  if (!plugin?.startSession) return false;
  try {
    const res = await plugin.startSession(payload);
    return Boolean(res?.active);
  } catch {
    return false;
  }
}

export async function updateNativeTracksideSession(
  payload: NativeTracksideSessionPayload
): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyTrackside;
  if (!plugin?.updateSession) return false;
  try {
    const res = await plugin.updateSession(payload);
    return Boolean(res?.active);
  } catch {
    return false;
  }
}

export async function stopNativeTracksideSession(): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  const plugin = getHardwarePlugins().MeetReadyTrackside;
  if (!plugin?.stopSession) return;
  try {
    await plugin.stopSession();
  } catch {
    // ignore
  }
}

export async function setNativeVolumeButtonSplitsEnabled(enabled: boolean): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  const plugin = getHardwarePlugins().MeetReadyTrackside;
  if (!plugin?.setVolumeButtonSplitsEnabled) return;
  try {
    await plugin.setVolumeButtonSplitsEnabled({ enabled });
  } catch {
    // ignore
  }
}

export function registerNativeTracksideActionListener(
  onAction: (event: NativeTracksideActionEvent) => void
): () => void {
  if (!isNativeCapacitorApp()) return () => {};
  const plugin = getHardwarePlugins().MeetReadyTrackside;
  if (!plugin?.addListener) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;
  void Promise.resolve(
    plugin.addListener('tracksideAction', (ev) => {
      if (!disposed && ev?.action) onAction(ev);
    })
  ).then((h) => {
    if (disposed) void h?.remove?.();
    else handle = h || null;
  });
  return () => {
    disposed = true;
    void handle?.remove?.();
  };
}

// ---------------------------------------------------------------------------
// 3. MeetReadyHealth
// ---------------------------------------------------------------------------

export async function isCustomNativeHealthAvailable(): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.isAvailable) return false;
  try {
    const res = await plugin.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function requestCustomNativeHealthAuth(opts: {
  read: string[];
  write?: string[];
}): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.requestAuthorization) return false;
  try {
    const res = await plugin.requestAuthorization(opts);
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function queryNativeHealthWorkouts(
  days = 14
): Promise<NativeHealthWorkoutRecord[]> {
  if (!isNativeCapacitorApp()) return [];
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.queryWorkouts) return [];
  try {
    const res = await plugin.queryWorkouts({ days: Math.max(1, Math.min(90, days)) });
    return Array.isArray(res?.workouts) ? res.workouts : [];
  } catch {
    return [];
  }
}

export async function saveNativeHealthWorkout(opts: {
  title: string;
  startDateIso: string;
  endDateIso: string;
  distanceMeters?: number;
  caloriesKcal?: number;
}): Promise<{ saved: boolean; id?: string }> {
  if (!isNativeCapacitorApp()) return { saved: false };
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.saveWorkout) return { saved: false };
  try {
    return await plugin.saveWorkout(opts);
  } catch {
    return { saved: false };
  }
}

export async function enableNativeHealthBackgroundSync(): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.enableBackgroundSync) return false;
  try {
    const res = await plugin.enableBackgroundSync();
    return Boolean(res?.enabled);
  } catch {
    return false;
  }
}

export function registerNativeHealthUpdateListener(
  onUpdate: (ev: { sampleType?: string }) => void
): () => void {
  if (!isNativeCapacitorApp()) return () => {};
  const plugin = getHardwarePlugins().MeetReadyHealth;
  if (!plugin?.addListener) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;
  void Promise.resolve(
    plugin.addListener('healthDataUpdated', (ev) => {
      if (!disposed) onUpdate(ev || {});
    })
  ).then((h) => {
    if (disposed) void h?.remove?.();
    else handle = h || null;
  });
  return () => {
    disposed = true;
    void handle?.remove?.();
  };
}

// ---------------------------------------------------------------------------
// 4. MeetReadyBle
// ---------------------------------------------------------------------------

export async function isNativeBleAvailable(): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.isAvailable) return false;
  try {
    const res = await plugin.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function startNativeBleScan(services?: string[]): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.startScan) return false;
  try {
    const res = await plugin.startScan(services ? { services } : undefined);
    return Boolean(res?.scanning);
  } catch {
    return false;
  }
}

export async function stopNativeBleScan(): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.stopScan) return;
  try {
    await plugin.stopScan();
  } catch {
    // ignore
  }
}

export async function connectNativeBleDevice(deviceId: string): Promise<boolean> {
  if (!isNativeCapacitorApp() || !deviceId) return false;
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.connect) return false;
  try {
    const res = await plugin.connect({ deviceId });
    return Boolean(res?.connected);
  } catch {
    return false;
  }
}

export async function disconnectNativeBleDevice(deviceId: string): Promise<void> {
  if (!isNativeCapacitorApp() || !deviceId) return;
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.disconnect) return;
  try {
    await plugin.disconnect({ deviceId });
  } catch {
    // ignore
  }
}

export function registerNativeBleTelemetryListener(
  onTelemetry: (ev: NativeBleTelemetryEvent) => void
): () => void {
  if (!isNativeCapacitorApp()) return () => {};
  const plugin = getHardwarePlugins().MeetReadyBle;
  if (!plugin?.addListener) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;
  void Promise.resolve(
    plugin.addListener('bleTelemetry', (ev) => {
      if (!disposed && ev?.deviceId) onTelemetry(ev);
    })
  ).then((h) => {
    if (disposed) void h?.remove?.();
    else handle = h || null;
  });
  return () => {
    disposed = true;
    void handle?.remove?.();
  };
}
