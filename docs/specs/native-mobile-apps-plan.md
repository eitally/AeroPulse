# MeetReady Native Mobile Architecture & Engineering Plan (iOS & Android)

**Status:** Approved Engineering Blueprint · **Baseline:** MeetReady `v2.1.0` (React 19, Vite 8.3, TypeScript 7.0, Capacitor config scaffolded)  
**Portability Guard Verified:** `tests/mobileCorePortability.test.ts` (**2/2 passed**), confirming `src/physiology/` (41 modules) and `src/types/` contain **zero** DOM globals and **zero** React/UI imports (~28,333 portable TypeScript lines).

---

## 1. Current Repository Readiness & Critical Production Gaps

MeetReady already includes foundational mobile bridges, alongside four production-blocking gaps that must be closed before App Store and Google Play submission:

| Layer | Existing Repository Assets | Critical Gaps to Close |
| :--- | :--- | :--- |
| **Shell & Config** | `capacitor.config.ts` (`appId: 'app.meetready.mobile'`, `iosScheme: 'capacitor'`, `androidScheme: 'https'`, `limitsNavigationsToAppBoundDomains: true`) | Install `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android` in `package.json`; generate `ios/` and `android/` targets. |
| **Client Hardware Bridge** | `src/utils/nativeMobileBridge.ts` (zero-bundle-cost `window.Capacitor.Plugins` runtime bridge for Haptics, KeepAwake, StatusBar, Filesystem, Share, Preferences, Push, Health) | Wire `useTracksideLifecycleEffects.ts` to native KeepAwake & Haptics; build native BLE HR (`0x180D`), iOS Live Activities / Dynamic Island, Android Foreground Service, and hardware volume-button split listeners. |
| **Native Auth & Cookies** | `authRouter.ts` (`?native=1` redirect + `POST /api/auth/apple/native`), `securityUtils.ts` (`x-session-token` + `capacitor://localhost` CORS allowlist) | Client fetches call relative `/api/...` relying on cookies (dropped under `WKWebView` ITP). Need `nativeApiTransport.ts` (`https://meetready.app` base rewrite + `Authorization: Bearer` / `x-session-token`), Keychain / `EncryptedSharedPreferences` instead of unencrypted `Preferences`, and short-lived PKCE `authCode` exchange instead of `sessionToken` in deep-link query params. |
| **Native Push** | `server/nativePushService.ts`, `messagingAndPushRouter.ts` (`/api/push/native/register`), `dispatchMeetSafetyPushAsync()` | `sendViaFcmLegacyOrV1()` currently calls legacy `https://fcm.googleapis.com/fcm/send` (retired by Google) and lacks direct APNs HTTP/2 (`node:http2` ES256 provider JWT). |
| **Health & Store Billing** | `src/utils/nativeHealthSync.ts` (SDNN vs RMSSD 14-day baseline isolation), `/api/health/biometrics/*`, `TeamBillingAndPoModal.tsx` (`isNativeIosApp()` hides Stripe checkout) | Implement Swift `HealthKit` & Kotlin `HealthConnect` plugins (including `HKWorkout` / `ExerciseSessionRecord` & background delivery); add Apple Privacy Manifest (`PrivacyInfo.xcprivacy`), AASA (`/.well-known/apple-app-site-association`), and Play `assetlinks.json`. |

---

## 2. Architecture Recommendation & Decision Matrix

| Criterion | **Option A: Capacitor 7 + Custom Swift/Kotlin Plugins (Recommended)** | Option B: React Native + Expo SDK 52+ | Option C: Pure Native (SwiftUI + Compose) |
| :--- | :--- | :--- | :--- |
| **UI & Design System (`DESIGN.md`) Reuse** | **~95% direct reuse** across React 19, Tailwind v4, `DESIGN.md` palette, `uPlot`, `Leaflet`, and all 5 role workspaces. | **0% UI reuse** (rewrite charts, maps, styling, and 100+ screens). | **0% UI reuse + 2× UI engineering cost.** |
| **Physiology & Types Reuse (`src/physiology/`)** | **100% direct reuse** across Web PWA, iOS, and Android. | **~45% reuse** (UI hooks, Dexie, Web Workers rewritten). | **0% direct reuse** (full Swift + Kotlin port). |
| **Hardware Parity (HealthKit, BLE, Live Activities)** | **Full native parity** via 4 dedicated Swift + Kotlin Capacitor plugins (`MeetReadySecureAuth`, `MeetReadyHealth`, `MeetReadyTrackside`, `MeetReadyBle`). | High via custom Expo Modules (still requires Swift/Kotlin native modules for Live Activities & Health Connect). | 100% native. |
| **Web PWA Regression Risk** | **Zero** (`nativeMobileBridge.ts` lazy runtime detection keeps `0 KB` overhead on web bundle). | High (permanent roadmap split). | Very high. |
| **Estimated Delivery Time** | **16 weeks** to simultaneous App Store + Google Play launch. | 6–9 months. | 12–18 months. |

**Architectural Decision:** Adopt **Option A — Capacitor 7 + 4 Native Swift/Kotlin Plugins + Extracted `@meetready/core` Package**. This captures 100% of MeetReady's `DESIGN.md` craft and complex track/coaching workflows while giving coaches and athletes true OS-level hardware access where mobile glass falls short (lock-screen stopwatch, volume-button chute timing, overnight HRV background sync, BLE chest straps).

---

## 3. Shared `@meetready/core` & Native Auth Architecture

### 3.1 Workspace Package Extraction (`packages/core`)
- Add `"workspaces": ["packages/*"]` to root `package.json`.
- Extract pure modules into `packages/core/src/` with zero DOM/React dependencies (verified by extending `tests/mobileCorePortability.test.ts`):
  - `packages/core/src/types/` & thin `src/types.ts` facade (`<= 120` lines).
  - `packages/core/src/physiology/` (all 41 physiology engines, including `athleteRacePredictorEngine.ts`, `trackSpeedReserveEngine.ts`, `scholasticEngine.ts`).
  - `packages/core/src/health/nativeHealthSync.ts` (SDNN vs RMSSD normalization).
  - `packages/core/src/stopwatch/stopwatchReducer.ts` (pure state transitions extracted from `src/hooks/useTracksideStopwatch.ts`: `computeElapsedMs`, `applyToggleStartPause`, `applyTapRunnerSplit`, `applyExtendWorkoutRestPlus30s`, `applyConvertRemainingToCv`, `applyEndSessionStimulusAchieved`).
- Keep explicit `.ts` relative import extensions across `packages/core/src/` and `server/` so Node 22 native TypeScript ESM (`scripts/checkBundleBudget.mjs`) remains 100% compatible.

### 3.2 Native API Transport & Hardware-Backed Auth
1. **`src/utils/nativeApiTransport.ts` (boot-installed in `src/main.tsx`):**
   - Intercepts relative `/api/*` and `/auth/*` fetches under Capacitor and prefixes `https://meetready.app` (or `VITE_API_BASE_URL`).
   - Hydrates session token from hardware Keychain / Android Keystore **before** initial React render, injecting `Authorization: Bearer <token>` and `x-session-token` headers cleanly (bypassing broken third-party WebView cookies).
2. **`server/securityUtils.ts` & `server/routers/authRouter.ts` Upgrade:**
   - Parse `Authorization: Bearer` in `getVerifiedSessionClaims(req)`, add rolling token refresh + Vault revocation (`revoked_session_<sid>`), and upgrade `?native=1` deep-link returns (`meetready://auth-callback`) to a **60-second single-use PKCE `authCode`** exchanged via `POST /api/auth/native/exchange` so tokens never touch OS deep-link logs.
3. **Native OAuth & Secure KV (`MeetReadySecureAuth` plugin):**
   - iOS: Native `ASAuthorizationAppleIDProvider` -> `POST /api/auth/apple/native`, `ASWebAuthenticationSession` for Google/Strava/Garmin/COROS/Wahoo/Polar OAuth, Keychain storage (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`).
   - Android: Chrome Custom Tabs + verified App Links (`/.well-known/assetlinks.json`), `EncryptedSharedPreferences` (`AES256_GCM`, `allowBackup="false"`).

---

## 4. Native Hardware, Stopwatch & Push Roadmap

### 4.1 Apple HealthKit & Android Health Connect (`MeetReadyHealth`)
- **iOS (`HealthKit`):** Read `heartRateVariabilitySDNN` (`hrvSdnnMs`), `restingHeartRate`, `sleepAnalysis` (Core/Deep/REM aggregation), `HKWorkout`, `HKWorkoutRoute`, and 1Hz heart-rate/running-power/stride series (`sourceBadges: ['Apple Watch']` — passes `server/cleanRoomFirewall.ts`!). Enable `HKObserverQuery` + `HKHealthStore.enableBackgroundDelivery(.hourly)` + `BGAppRefreshTask` (`app.meetready.mobile.healthsync`). Optional opt-in `HKWorkout` write-back for Trackside Stopwatch sessions.
- **Android (`HealthConnectClient`):** Read `SleepSessionRecord`, `HeartRateVariabilityRmssdRecord` (`hrvRmssdMs`), `RestingHeartRateRecord`, `ExerciseSessionRecord`, and `ExerciseRoute` (`READ_HEALTH_DATA_IN_BACKGROUND`). Schedule 6-hour incremental `WorkManager` delta sync using persisted `changesToken`.

### 4.2 CoreBluetooth & Android BLE Sensors (`MeetReadyBle`)
- Parse standard GATT profiles (`0x180D` Heart Rate + RR intervals for real-time HRV/HRR60 recovery, `0x1814` Running Speed & Cadence for indoor/track calibration, `0x1818` Cycling Power for cross-training swaps, `0x180F` Battery).
- Enable iOS `bluetooth-central` state restoration and Android BLE foreground binding; persist 1Hz `ActivityStreamSet` directly to SQLite.

### 4.3 Trackside Stopwatch Native Experience (`MeetReadyTrackside`)
- **iOS Live Activities & Dynamic Island (`ActivityKit` + WidgetExtension):** Native `Text(timerInterval:countsDown:false)` chronometer ticks at 60fps on the lock screen with active rest countdown, last split display, and iOS 17+ interactive `LiveActivityIntent` buttons (`[CHUTE]`, `[PAUSE]`).
- **Android Foreground Service:** Persistent `NotificationCompat` chronometer (`foregroundServiceType="specialUse"`) with lock-screen Chute/Pause actions and `PARTIAL_WAKE_LOCK`.
- **Hardware Volume-Button Split Trigger (Eyes-on-Track):** Intercept physical Volume Up/Down (`AVAudioSession.outputVolume` KVO on iOS; `MainActivity.onKeyDown` on Android) as Chute/Lap tap with haptic feedback via `nativeMobileBridge.ts` — coaches never have to look down at glass during finishes.

### 4.4 APNs HTTP/2 & FCM HTTP v1 Push Notifications (`server/nativePushService.ts`)
- Replace decommissioned `fcm.googleapis.com/fcm/send` with:
  - **iOS:** Direct HTTP/2 `api.push.apple.com/3/device/:token` using `node:http2` + ES256 JWT (`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`), automatic `410 Unregistered` pruning, and `interruption-level: "time-sensitive"` for emergency lightning/heat safety holds.
  - **Android:** FCM HTTP v1 (`FCM_SERVICE_ACCOUNT_JSON` OAuth2 token) routing emergency weather holds to high-importance `meetready_emergency_safety` channel.

---

## 5. Offline-First Native SQLite ↔ `thresh_*` Postgres Sync

- Add a `TelemetryPersistenceDriver` abstraction behind `src/utils/telemetryStorage/` and `src/db/workoutStore.ts`: `DexieDriver` on Web PWA, `CapacitorSqliteDriver` (`@capacitor-community/sqlite`) on native iOS/Android (prevents Safari/WebKit 7-day storage eviction on offline field phones).
- Tables: `activities`, `activity_streams` (`fflate`-compressed `ActivityStreamSet` blobs saving ~80% flash), `wellness_days`, `planned_events`, `gear_items`, `stopwatch_state`, and unified `sync_outbox` (`clientBatchId` / `clientMessageId` / `clientSubmissionId` idempotency keys).
- Sync flushes automatically on app foreground, `@capacitor/network` reconnect (`XC` dead-zone drive home), and OS background refresh; logout/`DELETE /api/auth/account` truncates all user SQLite tables and wipes Keychain/Keystore (`clearAllUserBrowserStorage()`).

---

## 6. App Store & Google Play Compliance (Youth Safeguarding)

- **Age Rating & COPPA `<13`:** Do **not** enroll in Apple Kids Category or Google Play Families (`12+` on App Store, `13–15 / 16–17 / 18+` target audience on Play Console). Enforce `validateCoppaAgeInput()` and conservative `${birthYear}-12` minor gating *before* completing native OAuth/Apple Sign-In (`POST /api/auth/apple/native`).
- **Sign in with Apple (Guideline 4.8) & Account Deletion (5.1.1(v)):** Mandatory native `ASAuthorizationAppleIDProvider` on iOS alongside Google/Strava; in-app `DELETE /api/auth/account` clears server, Keychain/Keystore, and local SQLite completely.
- **HealthKit & Location Strings:** Declare explicit usage strings (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`, `NSBluetoothAlwaysUsageDescription`, `NSLocationWhenInUseUsageDescription` strictly for optional on-track attendance check-in), Apple Privacy Manifest (`PrivacyInfo.xcprivacy`, `NSPrivacyTracking = false`), and Google Play Health Connect Declaration.
- **SafeSport U18 & Institutional Billing (Guideline 3.1.3(e)):** Maintain server-enforced Guardian-CC (`403`), U18 weight masking, and FERPA `photoReleaseOptOut`. Keep `isNativeIosApp()` hiding Stripe checkout on iOS so school/district Net-30 POs comply cleanly with Apple's B2B/Edu enterprise exemption (add StoreKit 2 / Play Billing 7 only if launching an optional paid individual consumer tier later).

---

## 7. 16-Week Phased Delivery Roadmap, Budget & Sprint 1 Checklist

| Phase | Timeline | Core Deliverables | Exit Gate |
| :--- | :---: | :--- | :--- |
| **1. Core & Shell** | Weeks 1–3 | Extract `@meetready/core`; install Capacitor 7 + `ios/` & `android/`; build `nativeApiTransport.ts`, `Authorization: Bearer`, PKCE code exchange; deploy AASA + `assetlinks.json`. | CI green (`lint`, `test`, `check:bundle`, E2E); simulator login roundtrip passes. |
| **2. Auth & SQLite** | Weeks 4–6 | `MeetReadySecureAuth` (Keychain + Apple Sign-In + Custom Tabs + EncryptedSharedPreferences); `CapacitorSqliteDriver` + unified `sync_outbox`. | Airplane-mode cold boot loads multi-year archive + stopwatch splits; clean wipe on sign-out. |
| **3. Timing & Push** | Weeks 7–10 | `MeetReadyTrackside` (iOS Live Activities + Dynamic Island, Android Foreground Service, volume-button splits); APNs HTTP/2 + FCM HTTP v1 emergency & Guardian-CC push. | 30-min lock-screen timing test `<10ms` jitter; real push wakes locked iOS/Android. |
| **4. Health & BLE** | Weeks 11–13 | `MeetReadyHealth` (HealthKit + Health Connect + background observers + workouts) & `MeetReadyBle` (`0x180D`/`0x1814`/`0x1818`). | Overnight Apple Watch SDNN & Android RMSSD isolated syncs; 60-min Polar H10 BLE recording. |
| **5. Store Release** | Weeks 14–16 | Privacy Manifests, Health Connect review form, Fastlane CI (TestFlight + Play Internal), 10-day Trackside Coach/Athlete Beta, Production Store Submission. | Approved on App Store & Google Play with `0` P0/P1 crashes. |

**Cash Cost (excl. engineering):** `$99/yr` Apple Developer + `$25` one-time Google Play Console + `$0` APNs/FCM + optional `~$900–$1,400` physical test device kit (iPhone + Apple Watch SE + Pixel + Polar H10).

### Sprint 1 Kickoff Checklist
- [ ] Add npm workspaces (`packages/core`) and move `src/physiology/` + `src/types/` + pure stopwatch reducers with thin facades preserving `.ts` ESM imports.
- [ ] Install Capacitor 7 packages and scaffold `ios/` & `android/` projects (`app.meetready.mobile`).
- [ ] Add `nativeApiTransport.ts` + PKCE native exchange + `Authorization: Bearer` middleware.
- [ ] Add `.well-known/apple-app-site-association` and `.well-known/assetlinks.json` to `public/.well-known/`.
- [ ] Provision Apple Developer App Group (`group.app.meetready.mobile`), APNs `.p8` key, and Firebase Service Account JSON (`FCM_SERVICE_ACCOUNT_JSON`).
