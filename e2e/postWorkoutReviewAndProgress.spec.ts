import { expect, test } from '@playwright/test';

test.describe('Activities Telemetry Studio, Compare Mode & Progress Summary Hub', () => {
  test('Desktop (1440x900): Single-view Today -> dedicated Activities workbench, Compare view & Progress Summary Hub', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    // Pure single-view Today leads with Morning Readiness broadsheet & clickable Recent Sessions ledger
    await expect(page.getByTestId('today-readiness-panel')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('today-recent-sessions-ledger')).toBeVisible();
    await expect(page.getByTestId('today-tab-post-session')).toHaveCount(0);

    // Open dedicated Activities workspace -> Session Detail workbench
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await nav.getByRole('link', { name: 'Activities' }).click();
    await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('studio-desktop-sidebar')).toBeVisible();
    await expect(page.getByTestId('studio-sidebar-search')).toBeVisible();
    await expect(page.getByTestId('studio-kpi-ribbon')).toBeVisible();
    await expect(page.getByTestId('studio-intervals-table')).toBeVisible();
    await expect(page.getByTestId('studio-rpe-checkin-strip')).toBeVisible();

    // Switch right pane modes (Splits / Oval / Map) & save quick RPE check-in
    await page.getByTestId('studio-right-mode-oval').click();
    await expect(page.getByTestId('studio-oval-visualizer')).toBeVisible();
    await page.getByTestId('studio-right-mode-splits').click();
    await expect(page.getByTestId('studio-splits-progression-view')).toBeVisible();
    await page.getByTestId('studio-save-checkin-btn').click();

    // Switch to All Workouts & Compare pill modes cleanly
    await page.getByTestId('activities-mode-log').click();
    await expect(page.locator('table th', { hasText: 'Output (NP / Pace)' }).first()).toBeVisible();
    await page.getByTestId('activities-mode-compare').click();
    await page.getByTestId('activities-mode-studio').click();
    await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible();

    // Open Progress workspace -> Summary & Consistency opens by default
    await nav.getByRole('link', { name: 'Progress' }).click();
    await expect(page.getByTestId('progress-summary-hub')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('progress-scope-month').click();
    await page.getByTestId('progress-scope-year').click();
    await page.getByTestId('progress-volume-metric-load').click();

    // Click scatter dot -> verify inline Open / Compare bar launches Activities Session Detail directly
    await page.getByTestId('progress-scatter-dot-0').click();
    await expect(page.getByTestId('progress-selected-dot-bar')).toBeVisible();
    await page.getByTestId('progress-compare-selected-run-btn').click();
    await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): 4-tab mobile dock opens Runs cards -> Session Detail with 44px hit targets & zero overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const mobileDock = page.locator('nav[aria-label="Mobile primary workspaces"]');
    await expect(mobileDock.getByRole('button', { name: 'Runs' })).toBeVisible({ timeout: 15000 });
    const actTabBox = await mobileDock.getByRole('button', { name: 'Runs' }).boundingBox();
    expect(actTabBox).not.toBeNull();
    expect(actTabBox!.height).toBeGreaterThanOrEqual(44);

    await mobileDock.getByRole('button', { name: 'Runs' }).click();
    const mobileCards = page.getByTestId('activities-mobile-cards');
    await expect(mobileCards).toBeVisible({ timeout: 15000 });

    await page.getByTestId('mobile-activities-actions-btn').click();
    await page.getByTestId('mobile-activities-action-studio').click();
    await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible({ timeout: 10000 });

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
