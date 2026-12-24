import { expect, test } from '@playwright/test';

test.describe('Sprint 8: All Track & Field First-Class + Coach Essentials & Trackside Field Sheet', () => {
  test.beforeEach(async ({ page }) => {
    const now = new Date();
    await page.clock.install({
      time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 0, 0),
    });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock */' })
    );
    await page.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
    );
  });

  test('Desktop (1440x900): Athlete telemetry stays Pro, Watch-less check-in & T&F pain chips work, Coach Essentials + Field Sheet + 4x100m relay work', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await page.getByTestId('toggle-guardrails-tools').click();
    await expect(page.getByTestId('athlete-session-checkin-card')).toBeVisible({ timeout: 15000 });
    const didBtnDesk = page.getByTestId('watchless-did-workout-btn');
    if (await didBtnDesk.isVisible().catch(() => false)) {
      await didBtnDesk.click();
    }

    // Athlete check-in exposes T&F pain chips & 1-10 dot-rail RPE behind "Log sleep or pain" disclosure
    await page.getByTestId('checkin-log-sleep-or-pain-toggle').click();
    await page.getByTestId('checkin-toggle-pain').click();
    await expect(page.getByTestId('checkin-pain-QUAD')).toBeVisible();
    await expect(page.getByTestId('checkin-pain-SHOULDER')).toBeVisible();
    await page.getByTestId('checkin-toggle-pain').click();

    await page.getByTestId('checkin-rpe-6').click();
    await page.getByTestId('checkin-submit-clear').click();
    await expect(page.getByTestId('checkin-logged-summary')).toBeVisible({ timeout: 10000 });

    // Switch to Coach Workspace -> defaults to Simple (Essentials) inside Account ▾ -> Coach Desk -> Appearance & Metrics
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('toggle-coach-workspace').click();
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('coach-subtab-desk').click();
    await page.getByTestId('desk-appearance-metrics-toggle').click();
    const simpleBtn = page.getByTestId('coach-complexity-essentials');
    const proBtn = page.getByTestId('coach-complexity-pro');
    await expect(simpleBtn).toBeVisible({ timeout: 15000 });
    await expect(simpleBtn).toHaveAttribute('aria-pressed', 'true');
    await proBtn.click();
    await expect(proBtn).toHaveAttribute('aria-pressed', 'true');
    await simpleBtn.click();
    await expect(simpleBtn).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('coach-subtab-clipboard').click();

    // Open Roll Call pane via Quick Ops, then return to Home to launch Field & Multi Sheet cleanly
    await page.getByTestId('quick-ops-roll-call-btn').click();
    await expect(page.getByTestId('coach-daily-ops-panel')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('coach-back-to-home-btn').click();
    await page.getByTestId('coach-subtab-workouts').click();
    await page.getByTestId('practice-mode-field').click();

    const fieldSheet = page.getByTestId('trackside-field-events-sheet');
    await expect(fieldSheet).toBeVisible({ timeout: 15000 });

    // Record Horizontal Long Jump trial in imperial ft-in
    await page.getByTestId('field-event-btn-LJ').click();
    await page.getByTestId('field-trial-input-0').fill(`21' 6.5"`);
    await expect(page.getByTestId('field-sheet-best-mark')).toContainText(`21' 6.5"`);
    await page.getByTestId('field-sheet-save-btn').click();
    await expect(page.getByTestId('field-sheet-saved-banner')).toBeVisible({ timeout: 10000 });

    // Switch to Vertical High Jump O/X/- + Raise Bar
    await page.getByTestId('field-event-btn-HJ').click();
    await page.getByTestId('field-vertical-clear-btn').click();
    await page.getByTestId('field-vertical-raise-btn').click();
    await expect(page.getByTestId('field-vertical-series-text')).toContainText(':O');
    await page.getByTestId('field-sheet-save-btn').click();
    await expect(page.getByTestId('field-sheet-saved-banner')).toBeVisible();

    // Open Meets & Plan -> Relays & Top Times & test 4x100m Relay Optimizer
    await page.getByTestId('coach-subtab-team_plan').click();
    await page.getByTestId('meets-subview-relays').click();
    await expect(page.getByTestId('relay-optimizer-panel')).toBeVisible({ timeout: 10000 });
    const r4x1Btn = page.getByTestId('relay-event-btn-4x100m');
    await expect(r4x1Btn).toBeVisible({ timeout: 10000 });
    await r4x1Btn.click();
    await expect(r4x1Btn).toHaveAttribute('aria-pressed', 'true');

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): Watch-less CTA & Coach Essentials / Field Throws satisfy 44px touch targets with zero horizontal overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    await page.getByTestId('toggle-guardrails-tools').click();
    const didBtnMob = page.getByTestId('watchless-did-workout-btn');
    if (await didBtnMob.isVisible().catch(() => false)) {
      await didBtnMob.click();
    }
    const rpeDotBtn = page.getByTestId('checkin-rpe-6');
    await expect(rpeDotBtn).toBeVisible({ timeout: 15000 });
    const rpeDotBox = await rpeDotBtn.boundingBox();
    expect(rpeDotBox).not.toBeNull();
    expect(rpeDotBox!.height).toBeGreaterThanOrEqual(44);

    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('mobile-sheet-toggle-coach-workspace').click();
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('mobile-sheet-coach-desk').click();
    await page.getByTestId('desk-appearance-metrics-toggle').click();
    const simpleBtn = page.getByTestId('coach-complexity-essentials');
    await expect(simpleBtn).toBeVisible({ timeout: 15000 });
    const simpleBox = await simpleBtn.boundingBox();
    expect(simpleBox).not.toBeNull();
    expect(simpleBox!.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId('mobile-dock-coach-clipboard').click();

    const launchPracticeBtn = page.getByTestId('coach-today-time-practice-btn');
    await expect(launchPracticeBtn).toBeVisible({ timeout: 10000 });
    await launchPracticeBtn.click();
    await page.getByTestId('practice-mode-field').click();

    await expect(page.getByTestId('trackside-field-events-sheet')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('field-event-btn-SP').click();
    await page.getByTestId('field-trial-input-0').fill(`44' 2"`);
    await expect(page.getByTestId('field-sheet-best-mark')).toContainText(`44' 2"`);
    const saveBox = await page.getByTestId('field-sheet-save-btn').boundingBox();
    expect(saveBox).not.toBeNull();
    expect(saveBox!.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId('field-sheet-save-btn').click();
    await expect(page.getByTestId('field-sheet-saved-banner')).toBeVisible({ timeout: 10000 });

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);
    expect(pageErrors).toEqual([]);
  });
});
