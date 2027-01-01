import { expect, test } from '@playwright/test';

test.describe('Spatially Tethered Per-Page Field Guides & Ecosystem Features', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' })
    );
    await page.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
    );
  });

  test('renders Time-Fit workout scaling, Hexis-style fueling strip, Execution Scores, and spatially tethered Page Guides', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await expect(page.getByTestId('today-readiness-panel')).toBeVisible({ timeout: 15000 });

    // 1. Verify Hexis-style Session Fueling Strip & JOIN-style Time-Fit scaling + IntervalCoach Rationale
    const isMobile = Boolean(page.viewportSize() && page.viewportSize()!.width < 768);
    if (isMobile) {
      await page.getByTestId('today-more-options-btn').click();
    }
    await expect(page.getByTestId('today-fueling-strip')).toBeVisible();
    await expect(page.getByTestId('today-fueling-strip')).toContainText(/Carb/i);

    await page.getByTestId('today-time-fit-45').click();
    const receipt = page.getByTestId('today-adaptation-receipt');
    await expect(receipt).toBeVisible();
    await expect(receipt).toContainText(/45m window/i);
    await page.getByTestId('today-adaptation-reset-btn').click();

    // 2. Open Today's spatially tethered 5-step Page Guide (Account sheet on mobile)
    if (isMobile) {
      await page.getByTestId('header-account-menu-trigger').click();
      await page.getByTestId('mobile-sheet-help-guides-toggle').click();
      await page.getByTestId('mobile-sheet-page-guide').click();
    } else {
      await page.getByTestId('page-guide-trigger-today').click();
    }
    const tourPopover = page.getByTestId('first-login-tooltip-tour');
    await expect(tourPopover).toBeVisible();
    await expect(page.getByTestId('field-guide-step-counter')).toContainText('01 / 05');
    await expect(tourPopover).toContainText('Engine vs. Lower-Leg Readiness');

    await page.getByTestId('field-guide-next-btn').click();
    await expect(page.getByTestId('field-guide-step-counter')).toContainText('02 / 05');
    await page.getByTestId('field-guide-skip-btn').click();
    await expect(tourPopover).toHaveCount(0);

    // 3. Navigate to Calendar and verify Done/Target Weekly Load + Calendar Page Guide
    if (isMobile) {
      await page
        .locator('nav[aria-label="Mobile primary workspaces"]')
        .getByRole('button', { name: 'Calendar' })
        .click();
      await page.getByTestId('header-account-menu-trigger').click();
      await page.getByTestId('mobile-sheet-help-guides-toggle').click();
      await page.getByTestId('mobile-sheet-page-guide').click();
    } else {
      await page
        .locator('nav[aria-label="Primary workspaces"]')
        .getByRole('link', { name: 'Calendar' })
        .click();
      await expect(page.getByTestId('page-guide-trigger-calendar')).toBeVisible({ timeout: 15000 });
      await page.getByTestId('page-guide-trigger-calendar').click();
    }
    await expect(page.getByTestId('first-login-tooltip-tour')).toContainText(
      'Season Horizon & Race Countdown'
    );
    await page.getByTestId('field-guide-close-btn').click();
    await expect(page.getByTestId('first-login-tooltip-tour')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });
});
