import { expect, test } from '@playwright/test';

test.describe('Sprint B — Universal Meet Companion (/meet/:slug) & Volunteer Field Pass (/field-pass/:code)', () => {
  test('zero-login away visitor filters by opposing school, stars an athlete, adjusts rolling delay, inspects Scoreboard & FAT+Splits, and launches pre-loaded Fan Stopwatch', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');

    await page.goto('/meet/valley-classic-2026');
    await expect(page.getByTestId('public-meet-companion-page')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Valley Classic Invitational')).toBeVisible();

    // Stadium weather & conditions banner renders
    await expect(page.getByTestId('meet-weather-banner')).toBeVisible();

    // Official FAT badge & Coach-Timed Splits render on Girls 1600m Heat 1
    await expect(page.getByText(/OFFICIAL FAT/i).first()).toBeVisible();
    await expect(page.getByText(/Coach-Timed Splits/i).first()).toBeVisible();

    // Scoreboard tab renders live team standings & clinch banner + dual format toggle
    await page.getByTestId('meet-tab-scoreboard').click();
    await expect(page.getByTestId('meet-scoreboard-clinch')).toBeVisible();
    await page.getByRole('button', { name: /NFHS Dual 5-3-1/i }).click();

    // Logistics & Gate QR tab renders Visiting Logistics, Active Field Passes & .lif drop-in
    await page.getByTestId('meet-tab-logistics').click();
    await expect(page.getByTestId('meet-active-field-passes')).toBeVisible();
    await expect(page.getByTestId('meet-lif-dropin-card')).toBeVisible();

    // Return to Heats, filter to opposing school (Northview HS), adjust rolling delay (+15m), star athlete
    await page.getByTestId('meet-tab-heats').click();
    await page.getByRole('button', { name: 'Northview HS', exact: true }).click();
    await page.getByTestId('meet-delay-selector').getByRole('button', { name: /\+15m/i }).click();

    const followBtn = page.getByTestId('meet-follow-athlete-btn').first();
    await expect(followBtn).toBeVisible();
    await followBtn.click();
    await expect(followBtn).toHaveAttribute('aria-pressed', 'true');

    // Verify My Watchlist shows followed Northview athlete with zero login
    await page.getByTestId('meet-tab-watchlist').click();
    await expect(page.getByText(/Northview HS/i).first()).toBeVisible();

    // Return to Heats and click 1-tap "Time This Heat" into pre-loaded Fan Stopwatch
    await page.getByTestId('meet-tab-heats').click();
    const timeHeatBtn = page.locator('[data-testid^="meet-time-heat-btn-"]').first();
    await expect(timeHeatBtn).toBeVisible();
    await timeHeatBtn.click();

    await expect(page.getByTestId('fan-view-page')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('fan-loaded-heat-banner')).toBeVisible();
    await expect(page.getByTestId('fan-back-to-meet-btn')).toBeVisible();

    // Start gun, tap runner split after debounce, and verify Split Card PNG button is ready
    await page.getByTestId('meet-day-gun-btn').click();
    await page.waitForTimeout(220);
    await page.getByTestId('meet-day-runner-card-0').click();
    await expect(page.getByTestId('fan-download-split-card-btn')).toBeVisible();
  });

  test('30-second Paste Any Heat Sheet studio (/meet/new) parses multi-school FinishLynx lynx.evt with zero login', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');

    await page.goto('/meet/new');
    await expect(page.getByTestId('meet-paste-studio')).toBeVisible({ timeout: 15000 });

    const evtSample = [
      '10,1,1,Girls 800m Run Varsity,11:00 AM',
      ',501,1,Lin,Maya,Willow Glen HS',
      ',502,2,Reyes,Sofia,Northview HS',
    ].join('\n');

    await page.getByTestId('meet-paste-textarea').fill(evtSample);
    await page.getByTestId('meet-build-btn').click();

    await expect(page.getByTestId('meet-tab-heats')).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: 'Northview HS', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Willow Glen HS', exact: true })).toBeVisible();
  });

  test('zero-login Volunteer Field-Official Pad (/field-pass/DEMO-LJ-F1) records horizontal mark, FOUL, Check-Out, ranks live & exports .LFF', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');

    await page.goto('/field-pass/DEMO-LJ-F1');
    await expect(page.getByTestId('delegated-field-pass-page')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Long Jump/i).first()).toBeVisible();

    // Record a horizontal jump mark + wind, then FOUL on trial 2
    const markInput = page.locator('input[placeholder*="21-04"], input[aria-label*="Mark"], input[placeholder*="6.52"]').first();
    await expect(markInput).toBeVisible();
    await markInput.fill('18-06.5');
    await page.getByRole('button', { name: /Record Mark/i }).click();
    await page.getByTestId('field-pass-foul-btn').click();

    // Toggle track Check-Out on an athlete
    const checkoutBtn = page.getByTestId('field-pass-checkout-btn-0');
    await expect(checkoutBtn).toBeVisible();
    await checkoutBtn.click();

    // Download FieldLynx .LFF works cleanly offline
    await expect(page.getByTestId('field-pass-download-lff-btn')).toBeVisible();
    await page.getByTestId('field-pass-download-lff-btn').click();
    await expect(page.getByTestId('field-pass-toast')).toBeVisible();
  });

  test('Field-Official Pad surfaces live Lightning Hold safety alert from canonical /api/meets/public/:slug { meet } payload', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');

    const holdUntil = new Date(Date.now() + 30 * 60_000).toISOString();
    await page.route('**/api/meets/public/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/field-pass/')) {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          meet: {
            weatherStatus: {
              lightningActive: true,
              lightningHoldUntilIso: holdUntil,
              thermalAdvisory: 'NORMAL',
              updatedAt: new Date().toISOString(),
            },
          },
        }),
      });
    });

    await page.goto('/field-pass/DEMO-LJ-F1');
    await expect(page.getByTestId('delegated-field-pass-page')).toBeVisible({ timeout: 15000 });
    const alertBanner = page.getByTestId('field-pass-safety-alert');
    await expect(alertBanner).toBeVisible({ timeout: 10000 });
    await expect(alertBanner).toContainText(/LIGHTNING HOLD/i);
  });
});
