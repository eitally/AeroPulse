import { expect, test } from '@playwright/test';

test.describe('Post-Workout Review Studio, Inline Compare, Maps & Progress Hub', () => {
  test('Desktop (1440x900): Review Studio streams, diverging splits, inline compare, map drawer, RPE & Trends Progress Hub', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    // Default Analytics-First Overview surfaces Latest Activity & drillable Volume Spline immediately
    await expect(page.getByTestId('today-last-run-strip')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('today-volume-line-chart')).toBeVisible();

    await page.getByTestId('today-tab-post-session').click();
    await expect(page.getByTestId('today-post-session-card')).toBeVisible({ timeout: 15000 });

    // Single non-duplicated check-in card with 1-10 RPE rail
    await expect(page.getByTestId('athlete-session-checkin-card')).toHaveCount(1);

    // Interactive stream series toggles, click-to-pin crosshair & diverging split click
    await expect(page.getByTestId('activity-stream-canvas')).toBeVisible();
    await page.getByTestId('series-toggle-hr').click();
    await page.getByTestId('series-toggle-hr').click();

    const streamSvg = page.getByTestId('activity-stream-canvas').getByRole('img', { name: 'Activity Telemetry Streams' }).first().or(
      page.getByTestId('activity-stream-canvas').locator('svg[aria-label="Activity Telemetry Streams"]').first()
    );
    await streamSvg.click();
    await expect(page.getByTestId('stream-unpin-btn')).toBeVisible();
    await page.getByTestId('stream-unpin-btn').click();
    await expect(page.getByTestId('stream-unpin-btn')).toHaveCount(0);

    await expect(page.getByTestId('diverging-splits-panel')).toBeVisible();
    await page.getByTestId('split-row-0').click();

    // Activate inline Head-to-Head Compare Mode
    await page.getByTestId('review-compare-toggle-btn').click();
    await expect(page.getByTestId('inline-compare-selector-bar')).toBeVisible();
    await expect(page.getByTestId('compare-timeline-track')).toBeVisible();
    await expect(page.getByTestId('stream-compare-overlay-chart')).toBeVisible();
    await expect(page.getByTestId('diverging-splits-compare-table')).toBeVisible();
    await page.getByTestId('compare-split-row-0').click();

    // Expand interactive route & split map drawer and switch color overlay
    await page.getByTestId('review-compare-toggle-btn').click();
    await page.getByTestId('expand-split-map-btn').click();
    await expect(page.getByTestId('expanded-split-map-drawer')).toBeVisible();
    await page.getByTestId('map-overlay-hr').click();
    await page.getByTestId('close-expanded-map-btn').click();

    // Save RPE 7 linear rating
    await page.getByTestId('checkin-rpe-7').click();
    await page.getByTestId('checkin-submit-clear').click();
    await expect(page.getByTestId('checkin-logged-summary')).toContainText('RPE 7/10');

    // Open Progress workspace -> Trends & Progress Summary Hub
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await nav.getByRole('link', { name: 'Progress' }).click();
    await page.getByTestId('today-deep-dive-tab-trends').click();
    await expect(page.getByTestId('progress-summary-hub')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('progress-scope-month').click();
    await page.getByTestId('progress-scope-year').click();
    await page.getByTestId('progress-volume-metric-load').click();

    // Click scatter dot -> verify inline Open / Compare bar works & launches Activity Inspector in Compare mode
    await page.getByTestId('progress-scatter-dot-0').click();
    await expect(page.getByTestId('progress-selected-dot-bar')).toBeVisible();
    await page.getByTestId('progress-compare-selected-run-btn').click();
    await expect(page.getByTestId('stream-compare-overlay-chart')).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): Layout A Review Studio has single check-in dock, 44px hit targets & zero horizontal overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await page.getByTestId('today-tab-post-session').click();
    await expect(page.getByTestId('today-post-session-card')).toBeVisible({ timeout: 15000 });

    await expect(page.getByTestId('athlete-session-checkin-card')).toHaveCount(1);
    const rpeBox = await page.getByTestId('checkin-rpe-5').boundingBox();
    expect(rpeBox).not.toBeNull();
    expect(rpeBox!.height).toBeGreaterThanOrEqual(44);

    // Switch mobile review sub-tabs: Splits -> 90d & Segs -> Split Map
    await page.getByTestId('review-mobile-tab-context').click();
    await expect(page.getByTestId('prior-90d-context-panel')).toBeVisible();

    await page.getByTestId('review-mobile-tab-map').click();
    await expect(page.getByTestId('expanded-split-map-drawer')).toBeVisible();

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
