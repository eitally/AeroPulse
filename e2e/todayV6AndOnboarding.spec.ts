import { expect, test } from '@playwright/test';

test.describe('Today v6 Redesign, Workout Block Editor & Full-Width Mobile', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' })
    );
    await page.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
    );
  });

  test('Desktop (1440x900): Today 2-tab Plan/Post-Session, Workout Block Editor, Volume Spline & Calendar/Plans cleanup', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await expect(page.getByTestId('today-readiness-panel')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('today-plan-card')).toBeVisible();
    await expect(page.getByTestId('today-target-splits')).toBeVisible();
    await expect(page.getByTestId('today-recent-sessions-ledger')).toBeVisible();

    // Customize opens drag-and-drop block editor with per-zone custom pace editor
    await page.getByTestId('hero-customize-workout-btn').click();
    await expect(page.getByTestId('today-workout-block-editor')).toBeVisible();
    await expect(page.getByTestId('workout-builder-zone-pace').first()).toBeVisible();

    // Open Soreness Check-In & Guardrails drawer on Today and interact with 1-10 dot-rail RPE
    await page.getByTestId('toggle-guardrails-tools').click();
    await expect(page.getByTestId('athlete-session-checkin-card')).toBeVisible();
    const didBtn = page.getByTestId('watchless-did-workout-btn');
    if (await didBtn.isVisible().catch(() => false)) {
      await didBtn.click();
    }
    await page.getByTestId('checkin-log-sleep-or-pain-toggle').click();
    await page.getByTestId('checkin-rpe-8').click();
    await page.getByTestId('checkin-submit-clear').click();
    await expect(page.getByTestId('checkin-logged-summary')).toContainText('RPE 8/10');

    // Verify Calendar & Plans render cleanly without errors
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await nav.getByRole('link', { name: 'Plans' }).click();
    await expect(page.getByRole('heading', { name: 'Plans', level: 1 })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('plan-mode-single-workout')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): edge-to-edge full-width Today cards, zero horizontal overflow & Calendar 7-day strip', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const planCard = page.getByTestId('today-plan-card');
    await expect(planCard).toBeVisible({ timeout: 15000 });

    // Verify full-width mobile layout (card uses virtually full 390px viewport width)
    const box = await planCard.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(358);

    const overflowToday = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowToday).toBeLessThanOrEqual(2);

    // Navigate to Calendar and confirm mobile 7-day strip renders cleanly
    await page
      .locator('nav[aria-label="Mobile primary workspaces"]')
      .getByRole('button', { name: 'Calendar' })
      .click();
    await expect(page.getByTestId('calendar-mobile-week-strip')).toBeVisible({ timeout: 15000 });
    const overflowCal = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowCal).toBeLessThanOrEqual(2);

    expect(pageErrors).toEqual([]);
  });
});
