import { expect, test } from '@playwright/test';

test.describe('Option A Editorial Telemetry Studio & Fluid Desktop Workbench', () => {
  test('Desktop (1600x920): full-bleed fluid shell, Option A Studio, Simple|Pro toggle, split unit switcher, Calendar & Progress density', async ({
    page,
  }) => {
    const vp = page.viewportSize();
    test.skip(Boolean(vp && vp.width < 1024), 'Desktop only');

    await page.setViewportSize({ width: 1600, height: 920 });
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await expect(page.getByTestId('cockpit-content-stage')).toBeVisible({ timeout: 15000 });

    // Confirm desktop fluid workbench exceeds legacy 1440px container cap
    const stageBox = await page.getByTestId('cockpit-content-stage').boundingBox();
    expect(stageBox).not.toBeNull();
    expect(stageBox!.width).toBeGreaterThan(1480);

    // Simple | Pro lives cleanly in Settings (not cluttering the top header) and transforms Today live
    await expect(page.getByTestId('header-density-toggle')).toHaveCount(0);
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-profile-zones').click();
    await page.getByTestId('settings-nav-display').click();
    await expect(page.getByTestId('settings-density-toggle')).toBeVisible();
    await page.getByTestId('density-mode-simple').click();
    await expect(page.getByTestId('density-mode-simple')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('settings-back-to-workspace-btn').click();
    await expect(page.getByTestId('today-simple-threshold-summary')).toBeVisible();
    await expect(page.getByTestId('today-pro-calibration-anchors')).toHaveCount(0);
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-profile-zones').click();
    await page.getByTestId('settings-nav-display').click();
    await page.getByTestId('density-mode-pro').click();
    await expect(page.getByTestId('density-mode-pro')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('settings-back-to-workspace-btn').click();
    await expect(page.getByTestId('today-pro-calibration-anchors')).toBeVisible();

    // Navigate to Calendar (46/54 Split View default) -> Full Calendar Grid -> Full Studio
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await nav.getByRole('link', { name: 'Calendar' }).click();
    await expect(page.getByTestId('calendar-split-studio-shell')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('calendar-subview-grid').click();
    await expect(page.getByTestId('calendar-desktop-grid')).toBeVisible({ timeout: 15000 });
    const calBox = await page.getByTestId('calendar-desktop-grid').boundingBox();
    expect(calBox).not.toBeNull();
    expect(calBox!.width).toBeGreaterThan(1480);

    await page.getByTestId('calendar-subview-log').click();
    await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('studio-desktop-sidebar')).toBeVisible();
    await expect(page.getByTestId('studio-kpi-ribbon')).toBeVisible();
    await expect(page.getByTestId('studio-intervals-table')).toBeVisible();
    await expect(page.getByTestId('studio-rpe-checkin-strip')).toBeVisible();
    await expect(page.getByTestId('studio-athlete-baselines')).toBeVisible();

    // Verify split unit toggle (/400m -> /mi) and right-pane mode switch (Splits / Oval)
    await page.getByTestId('studio-split-unit-400m').click();
    await page.getByTestId('studio-right-mode-oval').click();
    await expect(page.getByTestId('studio-oval-visualizer')).toBeVisible();
    await page.getByTestId('studio-right-mode-splits').click();
    await expect(page.getByTestId('studio-splits-progression-view')).toBeVisible();

    // Click first interval row to lock highlight
    const firstRow = page.getByTestId('studio-intervals-table').locator('tbody tr').first();
    await firstRow.click();
    await expect(firstRow).toHaveAttribute('data-selected', 'true');

    // Click Today's Plan pinned row in sidebar -> switches inline without tab hijack
    const todayPlanBtn = page.getByTestId('studio-sidebar-today-plan');
    if (await todayPlanBtn.isVisible()) {
      await todayPlanBtn.click();
      await expect(page.getByTestId('studio-inline-today-plan')).toBeVisible();
      await page.getByRole('button', { name: /Back to Telemetry/i }).click();
      await expect(page.getByTestId('studio-kpi-ribbon')).toBeVisible();
    }

    // Confirm Progress view also stretches edge-to-edge cleanly
    await nav.getByRole('link', { name: 'Progress' }).click();
    await expect(page.getByTestId('standalone-progress-view')).toBeVisible({ timeout: 15000 });
    const progBox = await page.getByTestId('standalone-progress-view').boundingBox();
    expect(progBox).not.toBeNull();
    expect(progBox!.width).toBeGreaterThan(1480);

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): preserves mobile ergonomics with zero horizontal overflow', async ({
    page,
  }) => {
    const vp = page.viewportSize();
    test.skip(Boolean(vp && vp.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await expect(page.getByTestId('cockpit-content-stage')).toBeVisible({ timeout: 15000 });
    // Desktop header density pill must stay hidden on mobile
    await expect(page.getByTestId('header-density-toggle')).toBeHidden();

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
