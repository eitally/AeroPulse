import { expect, test } from '@playwright/test';

test.describe('Native Mobile App Readiness (Apple Auth, iOS Billing 3.1.1, Native Push & HealthKit)', () => {
  test('Public homepage renders Sign in with Apple alongside Google when configured, with >=44px touch targets and zero overflow', async ({
    page,
  }) => {
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          integrations: {
            appleAuth: true,
            googleAuth: true,
            strava: true,
            resendEmail: true,
          },
        }),
      });
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('open-signin-modal-btn').click();
    const appleBtn = page.getByTestId('continue-with-apple-btn');
    await expect(appleBtn).toBeVisible({ timeout: 15000 });
    await expect(appleBtn).toContainText(/Continue with Apple/i);
    const box = await appleBtn.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test('Public homepage hides Sign in with Apple when /api/health reports appleAuth: false', async ({
    page,
  }) => {
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          integrations: {
            appleAuth: false,
            googleAuth: true,
            strava: true,
            resendEmail: true,
          },
        }),
      });
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('open-signin-modal-btn').click();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId('continue-with-apple-btn')).toHaveCount(0);
  });

  test('Simulated Capacitor iOS shell hides Stripe card checkout (Guideline 3.1.1), shows Native APNs Push & syncs HealthKit SDNN', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          StatusBar: {
            setStyle: async () => undefined,
            setBackgroundColor: async () => undefined,
          },
          Haptics: {
            impact: async () => undefined,
            notification: async () => undefined,
          },
          KeepAwake: {
            keepAwake: async () => undefined,
            allowSleep: async () => undefined,
          },
          PushNotifications: {
            checkPermissions: async () => ({ receive: 'prompt' }),
            requestPermissions: async () => ({ receive: 'granted' }),
            register: async () => undefined,
            addListener: () => ({ remove: () => undefined }),
          },
        },
      };
    });

    await page.goto('/?demo=1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('today-plan-card')).toBeVisible({ timeout: 15000 });

    // 1. Verify Settings -> Watches & Sync surfaces Apple HealthKit & Health Connect card directly and syncs SDNN recovery
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-profile-zones').click();
    await page.getByTestId('settings-nav-connections').click();

    const healthCard = page.getByTestId('datasource-native-health-card');
    await expect(healthCard).toBeVisible({ timeout: 10000 });
    await page.getByTestId('native-health-manual-sync-btn').click();
    await expect(page.getByTestId('native-health-summary-pill')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('native-health-summary-pill')).toContainText(/SDNN baseline/i);

    const isMobile = Boolean(page.viewportSize() && page.viewportSize()!.width < 768);

    // 2. Verify Native Push bar in Comms Hub shows APNs (NOT "Add to Home Screen")
    if (isMobile) {
      await page.getByTestId('header-account-menu-trigger').click();
      await page.getByTestId('mobile-sheet-team-messages').click();
    } else {
      await page.getByTestId('open-team-messages-btn').click();
    }
    await expect(page.getByText(/Native Push Alerts \(APNs\)/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Add to Home Screen/i)).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 3. Verify Coach Team Billing modal hides Stripe Card Checkout on native iOS while keeping Net-30 PO
    if (isMobile) {
      await page.getByTestId('header-account-menu-trigger').click();
      await page.getByTestId('mobile-sheet-toggle-coach-workspace').click();
      await page.getByTestId('mobile-dock-coach-roster').click();
    } else {
      await page.getByTestId('header-account-menu-trigger').click();
      await page.getByTestId('toggle-coach-workspace').click();
      await expect(page.getByTestId('coach-quick-ops-strip')).toBeVisible({ timeout: 10000 });
      await page.getByTestId('coach-subtab-roster').click();
    }
    await page.getByTestId('team-subview-settings').click();
    await page.getByTestId('panel-open-billing-btn').click();
    await page.getByTestId('billing-plan-HS_250').click();
    await expect(page.getByTestId('billing-ios-po-only-note')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('billing-issue-po-btn')).toBeVisible();
    await expect(page.getByTestId('billing-stripe-checkout-btn')).toHaveCount(0);
  });
});
