# MeetReady Native Mobile Apps (iOS & Android via Capacitor)

This runbook documents the production architecture, 4 custom native hardware plugins, store compliance controls, environment variables, and GitHub Actions CI/CD release steps for the **MeetReady** iOS and Android native apps (`app.meetready.mobile`).

---

## 1. Architecture, Pre-Wired Bridges & Custom Hardware Plugins

| Capability | Web PWA | Native iOS / Android (`window.Capacitor`) | Source Module |
|---|---|---|---|
| **API Transport & PKCE** | Relative `/api/*` + HttpOnly cookies | Boot-time `https://meetready.app` rewrite + `Authorization: Bearer` + 60s PKCE `code` exchange (`POST /api/auth/native/exchange`) | [nativeApiTransport.ts](../../src/utils/nativeApiTransport.ts), [authRouter.ts](../../server/routers/authRouter.ts) |
| **Secure Auth (`MeetReadySecureAuth`)** | Google, Apple, Magic Link, Passkey, Strava | iOS Keychain + native `ASAuthorizationAppleIDProvider` + `ASWebAuthenticationSession`; Android `EncryptedSharedPreferences` (`AES256_GCM`) + Chrome Custom Tabs | [MeetReadySecureAuthPlugin.swift](../../ios/App/App/Plugins/MeetReadySecureAuthPlugin.swift), [MeetReadySecureAuthPlugin.kt](../../android/app/src/main/java/app/meetready/mobile/plugins/MeetReadySecureAuthPlugin.kt) |
| **Trackside Timing (`MeetReadyTrackside`)** | Web WakeLock + `navigator.vibrate` | iOS `ActivityKit` Live Activities + volume-button splits; Android `specialUse` Foreground Service chronometer + `PARTIAL_WAKE_LOCK` + hardware volume-button splits | [MeetReadyTracksidePlugin.swift](../../ios/App/App/Plugins/MeetReadyTracksidePlugin.swift), [MeetReadyTracksidePlugin.kt](../../android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyTracksidePlugin.kt) |
| **Biometrics (`MeetReadyHealth`)** | Garmin / Wahoo / Polar / Manual | Apple HealthKit (`SDNN`, sleep, `HKWorkout`, hourly `HKObserverQuery`) & Android Health Connect (`RMSSD`, sleep, `ExerciseSessionRecord`, 6h `WorkManager` delta sync) | [MeetReadyHealthPlugin.swift](../../ios/App/App/Plugins/MeetReadyHealthPlugin.swift), [MeetReadyHealthPlugin.kt](../../android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyHealthPlugin.kt) |
| **BLE Sensors (`MeetReadyBle`)** | Manual / watch upload | CoreBluetooth & Android BLE GATT (`0x180D` HR + RR, `0x1814` RSC, `0x1818` Power, `0x180F` Battery) | [MeetReadyBlePlugin.swift](../../ios/App/App/Plugins/MeetReadyBlePlugin.swift), [MeetReadyBlePlugin.kt](../../android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyBlePlugin.kt) |
| **Offline Persistence** | Dexie IndexedDB | `TelemetryPersistenceDriver` (`CapacitorSqliteDriver` via `@capacitor-community/sqlite` on native, `DexieFallbackDriver` on Web) | [persistenceDriver.ts](../../src/utils/telemetryStorage/persistenceDriver.ts) |
| **CORS & Universal Links** | `https://meetready.app` | Strictly allowlisted `capacitor://localhost`, `ionic://localhost`, `https://localhost`; `/.well-known/apple-app-site-association` & `/.well-known/assetlinks.json` (`Content-Type: application/json`) | [securityUtils.ts](../../server/securityUtils.ts), [vercel.json](../../vercel.json) |
| **iOS Billing Compliance (3.1.1)** | Stripe Card + Net-30 PO | External Stripe card checkout hidden on native iOS; $0 Founding Season & Institutional Net-30 School PO active | [TeamBillingAndPoModal.tsx](../../src/components/coach/TeamBillingAndPoModal.tsx) |
| **Push Notifications** | Web Push VAPID + Email Fallback | Direct APNs HTTP/2 (`node:http2` + ES256 `.p8` JWT, `time-sensitive` emergency holds) & FCM HTTP v1 (`meetready_emergency_safety` channel) | [nativePushService.ts](../../server/nativePushService.ts) |

---

## 2. Production Environment Variables (Vercel)

```bash
# Sign in with Apple (App Store Guideline 4.8)
APPLE_CLIENT_ID="app.meetready.web"              # Apple Services ID for web OAuth
APPLE_NATIVE_BUNDLE_ID="app.meetready.mobile"    # iOS App Bundle ID for native Sign in with Apple
APPLE_TEAM_ID="YOUR_10_CHAR_APPLE_TEAM_ID"
APPLE_KEY_ID="YOUR_10_CHAR_SIGN_IN_KEY_ID"
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"

# Native Push — Apple APNs HTTP/2 (.p8 Auth Key)
APNS_KEY_ID="YOUR_10_CHAR_APNS_KEY_ID"
APNS_TEAM_ID="YOUR_10_CHAR_APPLE_TEAM_ID"
APNS_BUNDLE_ID="app.meetready.mobile"
APNS_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"

# Native Push — Firebase Cloud Messaging HTTP v1 (Service Account JSON)
FCM_SERVICE_ACCOUNT_JSON='{"type":"service_account","project_id":"...","client_email":"...","private_key":"..."}'
```

Update `TEAMID_PLACEHOLDER` in `public/.well-known/apple-app-site-association` and the Play App Signing SHA-256 fingerprint in `public/.well-known/assetlinks.json` before submitting to App Store Connect / Play Console.

---

## 3. GitHub Actions CI/CD Workflows & Secrets Checklist

Mobile binaries build automatically in GitHub Actions without needing local Xcode or Android Studio:
- **Android ([mobile-android.yml](../../.github/workflows/mobile-android.yml)):** Builds a Debug APK on every manual dispatch and builds + uploads a signed `.aab` to Google Play (`internal` / `alpha` / `beta` / `production`) when release secrets are present.
- **iOS ([mobile-ios.yml](../../.github/workflows/mobile-ios.yml)):** Compiles all Swift plugins on `macos-15` Simulator on every dispatch and archives + uploads a signed `.ipa` to TestFlight when Apple distribution secrets are present.

Required GitHub Repository Secrets for store uploads:

| Platform | GitHub Secret Name | Value |
|---|---|---|
| **Android** | `ANDROID_GOOGLE_SERVICES_JSON_B64` | Base64-encoded `google-services.json` from Firebase |
| **Android** | `ANDROID_KEYSTORE_BASE64` | Base64-encoded upload keystore (`.jks`) |
| **Android** | `ANDROID_KEYSTORE_PASSWORD` | Upload keystore password |
| **Android** | `ANDROID_KEY_ALIAS` | Upload key alias |
| **Android** | `ANDROID_KEY_PASSWORD` | Upload key password |
| **Android** | `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Google Play Console API service account JSON |
| **iOS** | `APPLE_TEAM_ID` | 10-char Apple Developer Team ID |
| **iOS** | `IOS_DIST_CERT_P12_B64` | Base64-encoded Apple Distribution `.p12` certificate |
| **iOS** | `IOS_DIST_CERT_PASSWORD` | `.p12` export password |
| **iOS** | `IOS_PROVISIONING_PROFILE_B64` | Base64-encoded App Store provisioning profile for `app.meetready.mobile` |
| **iOS** | `APP_STORE_CONNECT_API_KEY_B64` | Base64-encoded App Store Connect `.p8` key |
| **iOS** | `APP_STORE_CONNECT_KEY_ID` | App Store Connect Key ID |
| **iOS** | `APP_STORE_CONNECT_ISSUER_ID` | App Store Connect Issuer ID |

---

## 4. Local Packaging Commands (Optional)

```bash
npm run cap:sync
npx cap open ios      # macOS Xcode
npx cap open android  # Android Studio
```

---

## 5. Store Submission Checklist

- **Age Rating:** Target **12+ / 13+ Teen** (never Apple Kids or Google Play Families, as MeetReady hard-blocks COPPA `<13` accounts at onboarding and API level).
- **Privacy Labels / Data Safety:** Declare Health & Fitness (workouts, sleep, HRV), Contact Info (email, parent/guardian CC email), and Optional Location (trackside check-in). `NSPrivacyTracking = false` in `PrivacyInfo.xcprivacy`.
- **Account Deletion (Apple 5.1.1(v) & Play Policy):** Verified in-app `DELETE /api/auth/account` + Keychain/Keystore + local SQLite wipe.
- **Zero External Consumer Card Checkout on iOS (3.1.1):** Verified `billing-stripe-checkout-btn` is hidden when `isNativeIosApp()` is true.
