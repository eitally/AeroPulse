import { expect, test } from '@playwright/test';

test.describe('Sprint B — Universal Meet Companion (/meet/:slug)', () => {
  test('zero-login away visitor filters by opposing school, stars an athlete, adjusts rolling delay, and launches pre-loaded Fan Stopwatch with Split Card PNG', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');

    await page.goto('/meet/valley-classic-2026');
    await expect(page.getByTestId('public-meet-companion-page')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Valley Classic Invitational')).toBeVisible();

    // Filter to opposing school (Northview HS)
    await page.getByRole('button', { name: 'Northview HS', exact: true }).click();

    // Adjust rolling delay (+15m)
    await page.getByTestId('meet-delay-selector').getByRole('button', { name: /\+15m/i }).click();

    // Star an athlete into My Watchlist
    const followBtn = page.getByTestId('meet-follow-athlete-btn').first();
    await expect(followBtn).toBeVisible();
    await followBtn.click();
    await expect(followBtn).toHaveAttribute('aria-pressed', 'true');

    // Switch to My Watchlist tab and verify athlete appears with zero login
    await page.getByTestId('meet-tab-watchlist').click();
    await expect(page.getByText(/Northview HS/i).first()).toBeVisible();

    // Switch to Logistics & Gate QR tab and verify QR code renders
    await page.getByTestId('meet-tab-logistics').click();
    await expect(page.locator('svg').first()).toBeVisible();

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
});
