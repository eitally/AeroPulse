/**
 * MeetReady Native Mobile Bridge (Capacitor iOS & Android)
 *
 * Zero-dependency runtime bridge over `window.Capacitor.Plugins` so the web PWA
 * pays 0 KB of extra vendor bundle weight while native iOS/Android builds get
 * first-class access to:
 * - Platform detection (iOS Guideline 3.1.1 / 4.8 compliance)
 * - Keychain / Preferences session persistence
 * - System browser OAuth (`ASWebAuthenticationSession` / Chrome Custom Tabs)
 * - Universal Links / App Links (`appUrlOpen`) & foreground resume (`appStateChange`)
 * - Trackside Haptics (`@capacitor/haptics`) & Keep-Awake (`@capacitor-community/keep-awake`)
 * - Live Status Bar & `<meta name="theme-color">` sync
 * - Native `.FIT` / PNG / HTML export via `@capacitor/filesystem` + `@capacitor/share`
 * - Native APNs / FCM Push Notifications (`@capacitor/push-notifications`)
 * - Apple HealthKit & Android Health Connect nocturnal sleep/HRV sync
 */

import { STORAGE_KEYS } from './storageKeys.ts';

export type NativePlatform = 'ios' | 'android' | 'web';
export type NativeHapticStyle = 'LIGHT' | 'MEDIUM' | 'HEAVY' | 'SUCCESS' | 'WARNING' | 'ERROR';

export interface NativeHealthRecoverySample {
  date: string; // YYYY-MM-DD
  source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT';
  sleepSecs?: number;
  deepSleepSecs?: number;
  remSleepSecs?: number;
  sleepScore?: number;
  restingHR?: number;
  /** Apple Watch nocturnal/sporadic SDNN in ms (normalized separately from RMSSD) */
  hrvSdnnMs?: number;
  /** Health Connect / optical pre-wake RMSSD in ms */
  hrvRmssdMs?: number;
}

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorBrowserPlugin {
  open?: (opts: { url: string; presentationStyle?: 'fullscreen' | 'popover' }) => Promise<void>;
  close?: () => Promise<void>;
}

interface CapacitorHapticsPlugin {
  impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
}

interface CapacitorKeepAwakePlugin {
  keepAwake?: () => Promise<void>;
  allowSleep?: () => Promise<void>;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (opts: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }) => Promise<void>;
  setBackgroundColor?: (opts: { color: string }) => Promise<void>;
}

interface CapacitorFilesystemPlugin {
  writeFile?: (opts: {
    path: string;
    data: string;
    directory?: 'CACHE' | 'DOCUMENTS' | 'DATA';
    encoding?: 'utf8';
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share?: (opts: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface CapacitorPreferencesPlugin {
  get?: (opts: { key: string }) => Promise<{ value: string | null }>;
  set?: (opts: { key: string; value: string }) => Promise<void>;
  remove?: (opts: { key: string }) => Promise<void>;
}

interface CapacitorPushNotificationsPlugin {
  checkPermissions?: () => Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  requestPermissions?: () => Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  register?: () => Promise<void>;
  addListener?: (
    eventName: 'registration' | 'registrationError' | 'pushNotificationReceived' | 'pushNotificationActionPerformed',
    listener: (data: { value?: string; error?: string; notification?: { data?: { url?: string } } }) => void
  ) => Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: 'appStateChange' | 'appUrlOpen',
    listener: (event: { isActive?: boolean; url?: string }) => void
  ) => Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

interface CapacitorHealthPlugin {
  isAvailable?: () => Promise<{ available: boolean }>;
  requestAuthorization?: (opts: {
    read: string[];
    write?: string[];
  }) => Promise<{ granted?: boolean }>;
  queryRecoveryDays?: (opts: {
    days: number;
  }) => Promise<{ samples?: NativeHealthRecoverySample[] }>;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    Browser?: CapacitorBrowserPlugin;
    Haptics?: CapacitorHapticsPlugin;
    KeepAwake?: CapacitorKeepAwakePlugin;
    StatusBar?: CapacitorStatusBarPlugin;
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
    Preferences?: CapacitorPreferencesPlugin;
    SecureStoragePlugin?: CapacitorPreferencesPlugin;
    MeetReadySecureAuth?: CapacitorPreferencesPlugin;
    PushNotifications?: CapacitorPushNotificationsPlugin;
    App?: CapacitorAppPlugin;
    Health?: CapacitorHealthPlugin;
    HealthKit?: CapacitorHealthPlugin;
    MeetReadyHealth?: CapacitorHealthPlugin;
  };
}

function getCapacitorRuntime(): CapacitorRuntime | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { Capacitor?: CapacitorRuntime };
  return win.Capacitor || null;
}

export function getNativePlatform(): NativePlatform {
  const cap = getCapacitorRuntime();
  if (!cap) return 'web';
  const raw = String(cap.getPlatform?.() || '').toLowerCase();
  const isNative = Boolean(cap.isNativePlatform?.());
  if (!isNative && raw !== 'ios' && raw !== 'android') return 'web';
  if (raw === 'ios') return 'ios';
  if (raw === 'android') return 'android';
  return isNative ? 'ios' : 'web';
}

export function isNativeCapacitorApp(): boolean {
  return getNativePlatform() !== 'web';
}

export function isNativeIosApp(): boolean {
  return getNativePlatform() === 'ios';
}

export function isNativeAndroidApp(): boolean {
  return getNativePlatform() === 'android';
}

// ---------------------------------------------------------------------------
// 1. Keychain / Native Preferences Session Token Bridge
// ---------------------------------------------------------------------------

const NATIVE_SESSION_STORAGE_KEY = 'meetready_native_session_token_v1';

function getSecureKvPlugin(): CapacitorPreferencesPlugin | null {
  const plugins = getCapacitorRuntime()?.Plugins;
  return plugins?.MeetReadySecureAuth || plugins?.SecureStoragePlugin || plugins?.Preferences || null;
}

export async function persistNativeSessionToken(token: string): Promise<void> {
  if (!isNativeCapacitorApp() || !token) return;
  const kv = getSecureKvPlugin();
  if (!kv?.set) return;
  try {
    await kv.set({ key: NATIVE_SESSION_STORAGE_KEY, value: token });
  } catch {
    // Non-fatal fallback to localStorage
  }
}

export async function hydrateNativeSessionToken(): Promise<string | null> {
  if (!isNativeCapacitorApp()) return null;
  const kv = getSecureKvPlugin();
  if (!kv?.get) return null;
  try {
    const res = await kv.get({ key: NATIVE_SESSION_STORAGE_KEY });
    const val = res?.value?.trim() || null;
    if (val && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, val);
      } catch {
        // ignore
      }
    }
    return val;
  } catch {
    return null;
  }
}

export async function clearNativeSessionToken(): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  const kv = getSecureKvPlugin();
  if (!kv?.remove) return;
  try {
    await kv.remove({ key: NATIVE_SESSION_STORAGE_KEY });
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 2. Native System Browser OAuth (`ASWebAuthenticationSession` / Custom Tabs)
// ---------------------------------------------------------------------------

export async function openNativeOAuthUrl(url: string): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const browser = getCapacitorRuntime()?.Plugins?.Browser;
  if (!browser?.open) return false;
  try {
    await browser.open({ url, presentationStyle: 'popover' });
    return true;
  } catch {
    return false;
  }
}

export async function closeNativeOAuthBrowser(): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  const browser = getCapacitorRuntime()?.Plugins?.Browser;
  if (!browser?.close) return;
  try {
    await browser.close();
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 3. Trackside Haptics & Screen Keep-Awake
// ---------------------------------------------------------------------------

export function triggerNativeHaptic(style: NativeHapticStyle): void {
  const haptics = getCapacitorRuntime()?.Plugins?.Haptics;
  if (isNativeCapacitorApp() && haptics) {
    if (style === 'SUCCESS' || style === 'WARNING' || style === 'ERROR') {
      void haptics.notification?.({ type: style })?.catch(() => undefined);
      return;
    }
    void haptics.impact?.({ style })?.catch(() => undefined);
    return;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (style === 'WARNING' || style === 'ERROR') {
        navigator.vibrate([15, 35, 15]);
      } else if (style === 'MEDIUM' || style === 'HEAVY') {
        navigator.vibrate(15);
      } else {
        navigator.vibrate(10);
      }
    } catch {
      // ignore unsupported vibrate
    }
  }
}

let activeWebWakeLockSentinel: { release?: () => Promise<void> } | null = null;

export async function acquireNativeKeepAwake(): Promise<void> {
  const keepAwake = getCapacitorRuntime()?.Plugins?.KeepAwake;
  if (isNativeCapacitorApp() && keepAwake?.keepAwake) {
    try {
      await keepAwake.keepAwake();
      return;
    } catch {
      // fall through to Web WakeLock
    }
  }
  if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
    try {
      const wl = (
        navigator as unknown as {
          wakeLock?: { request?: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        }
      ).wakeLock;
      if (wl?.request && !activeWebWakeLockSentinel) {
        activeWebWakeLockSentinel = await wl.request('screen');
      }
    } catch {
      // WakeLock denied or unsupported
    }
  }
}

export async function releaseNativeKeepAwake(): Promise<void> {
  const keepAwake = getCapacitorRuntime()?.Plugins?.KeepAwake;
  if (isNativeCapacitorApp() && keepAwake?.allowSleep) {
    try {
      await keepAwake.allowSleep();
    } catch {
      // ignore
    }
  }
  if (activeWebWakeLockSentinel?.release) {
    const releaseFn = activeWebWakeLockSentinel.release.bind(activeWebWakeLockSentinel);
    activeWebWakeLockSentinel = null;
    try {
      await releaseFn();
    } catch {
      // ignore
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Native Status Bar & `<meta name="theme-color">` Live Sync
// ---------------------------------------------------------------------------

export function syncNativeStatusBar(isDark: boolean): void {
  const bgHex = isDark ? '#161917' : '#FAF8F4';
  if (typeof document !== 'undefined') {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = bgHex;
  }
  if (!isNativeCapacitorApp()) return;
  const statusBar = getCapacitorRuntime()?.Plugins?.StatusBar;
  if (!statusBar) return;
  void statusBar.setStyle?.({ style: isDark ? 'DARK' : 'LIGHT' })?.catch(() => undefined);
  if (isNativeAndroidApp()) {
    void statusBar.setBackgroundColor?.({ color: bgHex })?.catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// 5. Native File Export & Share Pipeline (`.FIT`, PNG, Printable HTML)
// ---------------------------------------------------------------------------

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function exportOrShareNativeFile(opts: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  textData?: string;
  title?: string;
}): Promise<boolean> {
  if (!isNativeCapacitorApp()) return false;
  const plugins = getCapacitorRuntime()?.Plugins;
  const fsPlugin = plugins?.Filesystem;
  const sharePlugin = plugins?.Share;
  if (!fsPlugin?.writeFile || !sharePlugin?.share) return false;
  try {
    const written = await fsPlugin.writeFile({
      path: opts.filename,
      data: opts.base64Data ?? opts.textData ?? '',
      directory: 'CACHE',
      ...(opts.textData !== undefined && opts.base64Data === undefined ? { encoding: 'utf8' as const } : {}),
    });
    if (!written?.uri) return false;
    await sharePlugin.share({
      title: opts.title || opts.filename,
      files: [written.uri],
      dialogTitle: opts.title || 'Share from MeetReady',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens printable HTML cleanly on Web (`window.open`) OR shares/downloads cleanly
 * on native iOS/Android WKWebView where `window.open('', '_blank')` fails silently.
 */
export function openPrintableHtmlSafe(html: string, title: string, filename: string): boolean {
  if (isNativeCapacitorApp()) {
    void exportOrShareNativeFile({
      filename,
      mimeType: 'text/html',
      textData: html,
      title,
    });
    return true;
  }
  if (typeof window === 'undefined') return false;
  const popup = window.open('', '_blank', 'width=860,height=920');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    return true;
  }
  // Popup blocked fallback: download standalone printable HTML
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 6. Native Push Notifications (APNs / FCM)
// ---------------------------------------------------------------------------

export async function getNativePushPermissionStatus(): Promise<
  'granted' | 'denied' | 'prompt' | 'unsupported'
> {
  if (!isNativeCapacitorApp()) return 'unsupported';
  const push = getCapacitorRuntime()?.Plugins?.PushNotifications;
  if (!push?.checkPermissions) return 'unsupported';
  try {
    const res = await push.checkPermissions();
    if (res.receive === 'granted') return 'granted';
    if (res.receive === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function registerNativePushDevice(): Promise<{
  ok: boolean;
  platform: 'ios' | 'android';
  token?: string;
  error?: string;
}> {
  const platform = getNativePlatform();
  if (platform === 'web') {
    return { ok: false, platform: 'ios', error: 'Native push is only available inside the iOS/Android app.' };
  }
  const push = getCapacitorRuntime()?.Plugins?.PushNotifications;
  if (!push?.requestPermissions || !push?.register || !push?.addListener) {
    return { ok: false, platform, error: 'PushNotifications native plugin is not available.' };
  }
  try {
    const perm = await push.requestPermissions();
    if (perm.receive !== 'granted') {
      return {
        ok: false,
        platform,
        error: 'Push notification permission was denied in device settings.',
      };
    }

    return await new Promise((resolve) => {
      let settled = false;
      let regHandle: CapacitorPluginListenerHandle | null = null;
      let errHandle: CapacitorPluginListenerHandle | null = null;
      const cleanup = () => {
        void regHandle?.remove?.();
        void errHandle?.remove?.();
      };
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          resolve({
            ok: false,
            platform,
            error: 'Timed out waiting for APNs/FCM device push token.',
          });
        }
      }, 10_000);

      void Promise.resolve(
        push.addListener?.('registration', (data) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          cleanup();
          if (data?.value) {
            resolve({ ok: true, platform, token: data.value });
          } else {
            resolve({ ok: false, platform, error: 'Empty native push token received.' });
          }
        })
      ).then((h) => {
        regHandle = h || null;
      });

      void Promise.resolve(
        push.addListener?.('registrationError', (data) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          cleanup();
          resolve({
            ok: false,
            platform,
            error: data?.error || 'Native push registration failed.',
          });
        })
      ).then((h) => {
        errHandle = h || null;
      });

      void push.register?.().catch((err: unknown) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cleanup();
        resolve({
          ok: false,
          platform,
          error: err instanceof Error ? err.message : 'Native push register() failed.',
        });
      });
    });
  } catch (err) {
    return {
      ok: false,
      platform,
      error: err instanceof Error ? err.message : 'Native push permission error.',
    };
  }
}

// ---------------------------------------------------------------------------
// 7. Native App Lifecycle (`appStateChange` & `appUrlOpen` Universal Links)
// ---------------------------------------------------------------------------

export function registerNativeAppStateListener(onActiveChange: (isActive: boolean) => void): () => void {
  if (!isNativeCapacitorApp()) return () => {};
  const app = getCapacitorRuntime()?.Plugins?.App;
  if (!app?.addListener) return () => {};
  let handle: CapacitorPluginListenerHandle | null = null;
  let disposed = false;
  void Promise.resolve(
    app.addListener('appStateChange', (ev) => {
      if (!disposed) onActiveChange(Boolean(ev?.isActive));
    })
  ).then((h) => {
    if (disposed) {
      void h?.remove?.();
    } else {
      handle = h || null;
    }
  });
  return () => {
    disposed = true;
    void handle?.remove?.();
  };
}

export function registerNativeUrlOpenListener(onUrlOpen: (url: string) => void): () => void {
  if (!isNativeCapacitorApp()) return () => {};
  const app = getCapacitorRuntime()?.Plugins?.App;
  if (!app?.addListener) return () => {};
  let handle: CapacitorPluginListenerHandle | null = null;
  let disposed = false;
  void Promise.resolve(
    app.addListener('appUrlOpen', (ev) => {
      if (!disposed && ev?.url) onUrlOpen(ev.url);
    })
  ).then((h) => {
    if (disposed) {
      void h?.remove?.();
    } else {
      handle = h || null;
    }
  });
  return () => {
    disposed = true;
    void handle?.remove?.();
  };
}

// ---------------------------------------------------------------------------
// 8. Native Apple HealthKit / Android Health Connect Reader
// ---------------------------------------------------------------------------

export function isNativeHealthBridgeAvailable(): boolean {
  if (!isNativeCapacitorApp()) return false;
  const plugins = getCapacitorRuntime()?.Plugins;
  return Boolean(plugins?.MeetReadyHealth || plugins?.Health || plugins?.HealthKit);
}

export async function readNativeHealthRecoveryDays(days = 14): Promise<{
  ok: boolean;
  source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT';
  samples: NativeHealthRecoverySample[];
  error?: string;
}> {
  const source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT' = isNativeAndroidApp()
    ? 'HEALTH_CONNECT'
    : 'APPLE_HEALTHKIT';
  const plugins = getCapacitorRuntime()?.Plugins;
  const healthPlugin = plugins?.MeetReadyHealth || plugins?.Health || plugins?.HealthKit;
  if (!isNativeCapacitorApp() || !healthPlugin) {
    return {
      ok: false,
      source,
      samples: [],
      error:
        source === 'APPLE_HEALTHKIT'
          ? 'Open the MeetReady iOS app to sync Apple HealthKit sleep & HRV directly.'
          : 'Open the MeetReady Android app to sync Health Connect sleep & HRV directly.',
    };
  }
  try {
    if (healthPlugin.isAvailable) {
      const avail = await healthPlugin.isAvailable();
      if (!avail?.available) {
        return {
          ok: false,
          source,
          samples: [],
          error: `${source === 'APPLE_HEALTHKIT' ? 'Apple Health' : 'Health Connect'} is not available on this device.`,
        };
      }
    }
    if (healthPlugin.requestAuthorization) {
      await healthPlugin.requestAuthorization({
        read: ['sleep', 'heartRateVariability', 'restingHeartRate', 'workouts', 'heartRate'],
      });
    }
    const res = await healthPlugin.queryRecoveryDays?.({ days: Math.max(1, Math.min(30, days)) });
    const samples = Array.isArray(res?.samples)
      ? res.samples.map((s) => ({ ...s, source }))
      : [];
    return { ok: true, source, samples };
  } catch (err) {
    return {
      ok: false,
      source,
      samples: [],
      error: err instanceof Error ? err.message : 'Unable to read native health recovery data.',
    };
  }
}

/**
 * Performs SPA navigation without full-page reloads (preserves offline WebView & Capacitor state).
 */
export function navigateSpaPath(nextPath: string): void {
  if (typeof window === 'undefined') return;
  try {
    const target = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  } catch {
    window.location.assign(nextPath);
  }
}
