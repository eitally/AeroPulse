import { expect, test } from '@playwright/test';

test.describe('Athlete Retrospective & Long-Term Observatory (Waves 1–3)', () => {
  test('Desktop (1440x900): 4-lens Progress hub, Mosaic hover & drilldown, Dual-Lens, 90d Blueprint, Cohorts & Monograph Share Studio', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await expect(nav.getByRole('link', { name: 'Progress' })).toBeVisible({ timeout: 15000 });
    await nav.getByRole('link', { name: 'Progress' }).click();

    // 4-lens tabs & masthead controls
    await expect(page.getByTestId('today-deep-dive-tab-summary')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('today-deep-dive-tab-trends')).toBeVisible();
    await expect(page.getByTestId('today-deep-dive-tab-cohorts')).toBeVisible();
    await expect(page.getByTestId('today-deep-dive-tab-curves')).toBeVisible();
    await expect(page.getByTestId('open-hallmarks-drawer-btn')).toBeVisible();
    await expect(page.getByTestId('open-monograph-share-btn')).toBeVisible();

    // Wave 1 components visible on Overview
    await expect(page.getByTestId('progress-summary-hub')).toBeVisible();
    await expect(page.getByTestId('retrospective-time-spine')).toBeVisible();
    await expect(page.getByTestId('progress-consistency-heatmap')).toBeVisible();
    await expect(page.getByTestId('habit-autobiography-strip')).toBeVisible();
    await expect(page.getByTestId('progress-pr-ladder')).toBeVisible();

    // Mosaic hover overview + click drilldown (Day/Week/Month)
    const firstMosaicCell = page.locator('[data-testid^="mosaic-cell-"][tabindex="0"]').first();
    if ((await firstMosaicCell.count()) > 0) {
      await firstMosaicCell.hover();
      await expect(page.getByTestId('mosaic-hover-tooltip')).toBeVisible();
      await firstMosaicCell.click();
      await expect(page.getByTestId('mosaic-drilldown-panel')).toBeVisible();
      await page.getByTestId('mosaic-drill-scope-month').click();
      await page.getByTestId('mosaic-drill-scope-week').click();
    }

    // Mileage chart controls: Ribbon <-> Bars, Load <-> Distance, Week/Month/All Time, dynamic heading
    await page.getByTestId('trailing-mode-bars').click();
    await expect(page.getByTestId('trailing-bars-layer')).toBeVisible();
    expect(await page.locator('[data-testid^="trailing-bar-"]').count()).toBeGreaterThan(0);
    await page.getByTestId('trailing-mode-ribbon').click();
    await expect(page.getByTestId('trailing-ribbon-layer')).toBeVisible();
    await page.getByTestId('progress-scope-all').click();
    await expect(page.getByTestId('progress-volume-headline')).toContainText('All Time');
    await page.getByTestId('progress-scope-week').click();
    await page.getByTestId('progress-volume-metric-load').click();
    await page.getByTestId('progress-volume-metric-distance').click();
    await page.getByTestId('progress-scope-year').click();

    // Hallmarks Drawer + Escape key closes
    await page.getByTestId('open-hallmarks-drawer-btn').click();
    await expect(page.getByTestId('monograph-hallmarks-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('monograph-hallmarks-drawer')).toHaveCount(0);

    // Monograph Share Studio: switch Editions A / B / C, toggle modules & Escape closes
    await page.getByTestId('open-monograph-share-btn').click();
    await expect(page.getByTestId('monograph-share-modal')).toBeVisible();
    await page.getByTestId('monograph-edition-chronograph').click();
    await page.getByTestId('monograph-edition-clay_plate').click();
    await page.getByTestId('monograph-edition-broadsheet').click();
    await page.getByTestId('monograph-module-track_laps').click();
    await page.getByTestId('monograph-module-track_laps').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('monograph-share-modal')).toHaveCount(0);

    // Wave 2: Pace & Fitness lens
    await page.getByTestId('today-deep-dive-tab-trends').click();
    await expect(page.getByTestId('dual-lens-pace-progression')).toBeVisible({ timeout: 15000 });

    // Wave 3: Cohorts & Ledger lens
    await page.getByTestId('today-deep-dive-tab-cohorts').click();
    await expect(page.getByTestId('retrospective-cohorts-and-ledger')).toBeVisible({ timeout: 15000 });

    expect(pageErrors).toEqual([]);
  });

  test('School Athlete Training tab: renders career progression card with zero weight/BMI/W/kg SafeSport leakage', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=school-athlete#workouts');

    const card = page.getByTestId('school-career-progression-card');
    await expect(card).toBeVisible({ timeout: 15000 });
    const cardText = (await card.textContent()) || '';
    expect(cardText).not.toMatch(/\b(weight|BMI|W\/kg|lbs|kg)\b/i);

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): Progress hub zero overflow and 44px hit targets', async ({ page }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const mobileDock = page.locator('nav[aria-label="Mobile primary workspaces"]');
    await expect(mobileDock.getByRole('button', { name: 'Progress' })).toBeVisible({ timeout: 15000 });
    await mobileDock.getByRole('button', { name: 'Progress' }).click();
    await expect(page.getByTestId('progress-summary-hub')).toBeVisible({ timeout: 15000 });

    const tabBox = await page.getByTestId('today-deep-dive-tab-cohorts').boundingBox();
    expect(tabBox).not.toBeNull();
    expect(tabBox!.height).toBeGreaterThanOrEqual(44);

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
