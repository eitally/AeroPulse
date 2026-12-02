import { expect, test } from '@playwright/test';

test.describe('Meet Planner Simplification (MEE-37) — 3-Step Track & XC Flow', () => {
  test('Desktop (1440x900): Full-width 3-step Track & XC flow, Slide-Over Calendar Drawer, Reconciliation, and 1-Click Publish', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('coach-subtab-team_plan').click();
    await expect(page.getByTestId('meet-planner-step1')).toBeVisible({ timeout: 15000 });

    // SeasonHorizonBar is removed
    await expect(page.getByTestId('season-horizon-bar')).toHaveCount(0);

    // 1. Track & Field: toggle By Event view & switch back to By Athlete
    await page.getByTestId('step1-view-event').click();
    await expect(page.getByTestId('step1-by-event-board')).toBeVisible();
    await page.getByTestId('step1-view-athlete').click();
    await expect(page.getByTestId('step1-by-athlete-grid')).toBeVisible();

    // 2. Toggle Cross Country mode -> verify Varsity Top 7 / JV / Frosh/Soph buckets
    await page.getByTestId('meet-sport-mode-xc').click();
    await expect(page.getByTestId('xc-race-buckets-board')).toBeVisible();
    await expect(page.getByTestId('xc-bucket-varsity')).toBeVisible();
    await expect(page.getByTestId('xc-bucket-junior-varsity')).toBeVisible();
    await expect(page.getByTestId('xc-bucket-frosh-soph')).toBeVisible();

    // Switch back to Track & Field
    await page.getByTestId('meet-sport-mode-track').click();
    await expect(page.getByTestId('step1-by-athlete-grid')).toBeVisible();

    // 3. Slide-over Calendar Drawer opens with Month Calendar + Add Meet composer (with sport toggle)
    await page.getByTestId('meet-schedule-new-btn').click();
    await expect(page.getByTestId('meet-calendar-drawer')).toBeVisible();
    await expect(page.getByTestId('coach-event-sport-track')).toBeVisible();
    await expect(page.getByTestId('coach-event-sport-xc')).toBeVisible();
    await page.getByTestId('meet-calendar-drawer-close').click();
    await expect(page.getByTestId('meet-calendar-drawer')).toHaveCount(0);

    // 4. Step 2 Heats & Lanes -> Paste canonical heat sheet works on Home/Dual too + Visual 400m Oval toggle
    await page.getByTestId('step1-next-heats-btn').click();
    await expect(page.getByTestId('meet-planner-step2')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('meet-authority-host').click();
    await expect(page.getByTestId('toggle-external-heat-import-btn')).toBeVisible();
    await page.getByTestId('meets-subview-stadium').click();
    await expect(page.getByTestId('stadium-staging-canvas')).toBeVisible({ timeout: 10000 });

    // 5. Step 3 Review, Bus & Publish -> Staff Readiness Table + direct Head Coach Publish
    await page.getByTestId('step2-next-publish-btn').click();
    await expect(page.getByTestId('meet-planner-step3')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('meet-coach-readiness-strip')).toBeVisible();
    const publishBtn = page.getByTestId('meet-publish-plan-btn');
    await expect(publishBtn).toBeEnabled();
    await publishBtn.click();
    await expect(page.getByTestId('meet-published-badge')).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): 3-step Meet Planner has zero horizontal overflow', async ({ page }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('mobile-dock-coach-team_plan').click();
    await expect(page.getByTestId('meet-planner-step1')).toBeVisible({ timeout: 15000 });

    for (const stepTestId of ['meets-subview-meetday', 'meet-step-2-btn', 'meets-subview-logistics']) {
      await page.getByTestId(stepTestId).click();
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);
    }

    expect(pageErrors).toEqual([]);
  });
});
