# MeetReady Native Mobile Apps (iOS & Android via Capacitor)

This runbook documents the production architecture, store compliance controls, environment variables, and build steps for the **MeetReady** iOS and Android native apps (`app.meetready.mobile`).

---

## 1. Architecture & Pre-Wired Bridges

| Capability | Web PWA | Native iOS / Android (`window.Capacitor`) | Source Module |
|---|---|---|---|
| **Auth & OAuth** | Google, Apple, Magic Link, Passkey, Strava | System browser OAuth (`@capacitor/browser` / `ASWebAuthenticationSession` / Custom Tabs) + `meetready://auth-callback` + Keychain/Preferences token mirror + native Apple `POST /api/auth/apple/native` | [nativeMobileBridge.ts](../../src/utils/nativeMobileBridge.ts), [authRouter.ts](../../server/routers/authRouter.ts), [appleAuthHelper.ts](../../server/appleAuthHelper.ts) |
| **CORS & Origins** | `https://meetready.app` | Strictly allowlisted `capacitor://localhost`, `ionic://localhost`, `https://localhost` | [securityUtils.ts](../../server/securityUtils.ts) |
| **Universal / App Links** | Direct URLs | `/.well-known/apple-app-site-association` & `/.well-known/assetlinks.json` | [apple-app-site-association](../../public/.well-known/apple-app-site-association), [assetlinks.json](../../public/.well-known/assetlinks.json) |
| **iOS Billing Compliance (3.1.1)** | Stripe Card + Net-30 PO | External Stripe card checkout hidden on native iOS; $0 Founding Season & Institutional Net-30 School PO active | [TeamBillingAndPoModal.tsx](../../src/components/coach/TeamBillingAndPoModal.tsx) |
| **Trackside Hardware** | Web WakeLock + `navigator.vibrate` | `@capacitor-community/keep-awake` + `@capacitor/haptics` on Gun/Split/Pause Guard/Field Marks | [MeetDayTrackInstrument.tsx](../../src/components/coach/MeetDayTrackInstrument.tsx), [DelegatedFieldPassPage.tsx](../../src/components/meet/DelegatedFieldPassPage.tsx) |
| **File Exports & Print** | Blob download / print window | `@capacitor/filesystem` (`Directory.Cache`) + `@capacitor/share` for `.FIT`, PNG Share Cards, ICE Binder & PO Invoices | [fitWorkoutEncoder.ts](../../src/utils/fitWorkoutEncoder.ts), [TodayShareRunCardModal.tsx](../../src/components/today/TodayShareRunCardModal.tsx) |
| **Push Notifications** | Web Push VAPID + Email Fallback | Native APNs / FCM registration (`POST /api/push/native/register`) + per-meet lock-screen Lightning Hold / Heat Abort topics (`POST /api/meets/public/:slug/push-topic`) | [nativePushService.ts](../../server/nativePushService.ts), [pushNotificationsClient.ts](../../src/utils/pushNotificationsClient.ts) |
| **Biometric Recovery** | Garmin / Wahoo / Polar / Manual | Apple HealthKit (`SDNN`) & Android Health Connect (`RMSSD`) nocturnal sleep/HRV sync with separate 14-day baseline normalization (`POST /api/health/biometrics/sync`) | [nativeHealthSync.ts](../../src/utils/nativeHealthSync.ts), [healthBiometricsRouter.ts](../../server/routers/healthBiometricsRouter.ts), [NativeHealthConnectCard.tsx](../../src/components/NativeHealthConnectCard.tsx) |

---

## 2. Production Environment Variables (Vercel)

```bash
# Sign in with Apple (App Store Guideline 4.8)
APPLE_CLIENT_ID="app.meetready.web"              # Apple Services ID for web OAuth
APPLE_NATIVE_BUNDLE_ID="app.meetready.mobile"    # iOS App Bundle ID for native Sign in with Apple
APPLE_TEAM_ID="YOUR_10_CHAR_APPLE_TEAM_ID"
APPLE_KEY_ID="YOUR_10_CHAR_SIGN_IN_KEY_ID"
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"

# Native Push (FCM / APNs)
FCM_SERVER_KEY="YOUR_FIREBASE_CLOUD_MESSAGING_KEY"
```

Update `TEAMID_PLACEHOLDER` in `public/.well-known/apple-app-site-association` and the release SHA-256 signing fingerprint in `public/.well-known/assetlinks.json` before submitting to App Store Connect / Play Console.

---

## 3. Packaging Commands (iOS Xcode / Android Studio)

```bash
npm install -D @capacitor/cli @capacitor/core @capacitor/ios @capacitor/android \
  @capacitor/app @capacitor/browser @capacitor/filesystem @capacitor/haptics \
  @capacitor/keyboard @capacitor/preferences @capacitor/push-notifications \
  @capacitor/share @capacitor/splash-screen @capacitor/status-bar \
  @capacitor-community/keep-awake

npm run build
npx cap add ios
npx cap add android
npx cap sync
npx cap open ios
npx cap open android
```

---

## 4. Store Submission Checklist

- **Age Rating:** Target **13+ / Teen** (never Kids/Families category, as MeetReady hard-blocks COPPA `<13` accounts at onboarding and API level).
- **Privacy Labels / Data Safety:** Declare Health & Fitness (workouts, sleep, HRV), Contact Info (email, parent/guardian CC email), and Precise Location (optional trackside GPS / geofence check-in).
- **Account Deletion (Apple 5.1.1(v) & Play Policy):** Verified in-app `DELETE /api/auth/account` + web deletion workflow in Account Settings.
- **Zero External Consumer Card Checkout on iOS (3.1.1):** Verified `billing-stripe-checkout-btn` is hidden when `isNativeIosApp()` is true.
