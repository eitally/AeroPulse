/**
 * MeetReady Capacitor Native Mobile Configuration (iOS & Android)
 *
 * Build & sync workflow (run on macOS for iOS Xcode / any OS for Android Studio):
 *   npm run build
 *   npx cap sync
 *   npx cap open ios      # or: npx cap open android
 *
 * Store Compliance Notes:
 * - Target rating: 13+ / Teen (COPPA <13 is hard-blocked at onboarding & API level).
 * - App Store Guideline 4.8: Sign in with Apple ships alongside Google/Strava OAuth.
 * - App Store Guideline 3.1.1: External Stripe card checkout is hidden on native iOS;
 *   institutional Net-30 School / ASB Purchase Orders remain enabled.
 */
const config = {
  appId: 'app.meetready.mobile',
  appName: 'MeetReady',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'meetready.app',
      'www.meetready.app',
      'accounts.google.com',
      'appleid.apple.com',
      'www.strava.com',
    ],
  },
  ios: {
    scheme: 'MeetReady',
    contentInset: 'automatic',
    limitsNavigationsToAppBoundDomains: true,
    preferredContentMode: 'mobile',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#121413',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#FAF8F4',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
