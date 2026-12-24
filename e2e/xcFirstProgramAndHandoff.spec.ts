import { expect, test } from '@playwright/test';

test.describe('XC-First Program Mode & Fall XC -> Track Handoff (MEE-38)', () => {
  test('Desktop (1440x900): 2-step XC onboarding with custom colors/logo, zero-clutter XC workspace (Desk-only program controls), and Expand to Track Co-Head Coach handoff', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });

    // 1. Switch Coach Demo into XC-Only mode from Coach Desk (no duplicative XC + Track / XC Only pill!)
    await expect(page.getByTestId('demo-program-mode-switcher')).toHaveCount(0);
    await expect(page.getByTestId('header-expand-to-track-btn')).toHaveCount(0);
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('coach-subtab-desk').click();
    await expect(page.getByTestId('desk-program-discipline-card')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('demo-program-mode-xc').click();
    await expect(page.getByTestId('desk-expand-to-track-btn')).toBeVisible();

    // Return to Coach Home: verify zero Program Mode / Expand to Track chrome in the main coach header
    await page.getByTestId('coach-subtab-clipboard').click();
    await expect(page.getByTestId('demo-program-mode-switcher')).toHaveCount(0);
    await expect(page.getByTestId('header-expand-to-track-btn')).toHaveCount(0);

    // Coach Home: calm Needs Attention list (no Sprints/Field pill strip)
    const dossier = page.getByTestId('desktop-squad-hover-strip');
    await expect(dossier).toContainText(/Needs Attention/i);
    await expect(dossier).not.toContainText('Sprints');
    await expect(dossier).not.toContainText('Field');

    // 2. Training: Field Marks tab hidden, Training Plan hides 7-group Track filter bar
    await page.getByTestId('coach-subtab-workouts').click();
    await expect(page.getByTestId('coach-practice-live-panel')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('practice-mode-field')).toHaveCount(0);
    await page.getByTestId('training-subtab-plan').click();
    await expect(page.getByTestId('calendar-group-filter-sprints')).toHaveCount(0);

    // 3. Meets: Track Event Group dropdown hidden, Cross Country pill + XC Race Buckets + Course Distance in Add Meet
    await page.getByTestId('coach-subtab-team_plan').click();
    await expect(page.getByTestId('meet-planner-step1')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('meets-event-group-scope-select')).toHaveCount(0);
    await expect(page.getByTestId('meet-xc-only-pill')).toBeVisible();
    await expect(page.getByTestId('xc-race-buckets-board')).toBeVisible();

    await page.getByTestId('meet-schedule-new-btn').click();
    await expect(page.getByTestId('coach-event-course-distance-input')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('meet-calendar-drawer-close').click();

    // 4. Team Hub -> Settings: XC Coaching Staff hides 7-lane Track matrix & shows Expand to Track banner
    await page.getByTestId('coach-subtab-roster').click();
    await page.getByTestId('team-subview-settings').click();
    await expect(page.getByTestId('settings-xc-expand-card')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('settings-staff-toggle').click();
    await expect(page.getByTestId('xc-staff-coverage-summary')).toBeVisible();
    await expect(page.getByTestId('staff-coverage-matrix')).toHaveCount(0);

    // 5. Guided "Expand to Track & Field" Wizard from Coach Desk with Batch Paste Sign-Up List & Co-Head Coach invite
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('coach-subtab-desk').click();
    await page.getByTestId('desk-expand-to-track-btn').click();
    await expect(page.getByTestId('expand-to-track-wizard-modal')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('expand-paste-signup-toggle').click();
    await page.getByTestId('expand-paste-signup-textarea').fill('Maya Chen\nEthan Patel\nSofia Rodriguez');
    await page.getByTestId('expand-apply-signup-btn').click();
    await expect(page.getByTestId('expand-paste-match-notice')).toContainText('Matched 3');
    await page.getByTestId('expand-track-step1-next').click();

    await page.getByTestId('expand-leadership-cohead').click();
    await expect(page.getByTestId('expand-cohead-fields')).toBeVisible();
    await page.getByTestId('expand-track-coach-name').fill('Coach Marcus Davis');
    await page.getByTestId('expand-track-confirm-btn').click();

    await expect(page.getByTestId('expand-track-success')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('expand-track-success')).toContainText('Coach Marcus Davis');
    await page.getByTestId('expand-track-done-btn').click();
    await expect(page.getByTestId('expand-to-track-wizard-modal')).toHaveCount(0);
    await expect(page.getByTestId('demo-program-mode-xc')).toBeVisible();

    // 6. Coach Setup Wizard: choosing Cross Country streamlines to 2 steps + custom colors & logo upload
    await page.getByTestId('coach-open-wizard-btn').click();
    await expect(page.getByTestId('coach-onboarding-wizard')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('wizard-discipline-cross_country').click();
    await expect(page.getByTestId('coach-onboarding-wizard')).toContainText('Step 1 of 2');
    await expect(page.getByTestId('wizard-primary-color-input')).toBeVisible();
    await expect(page.getByTestId('wizard-secondary-color-input')).toBeVisible();
    await expect(page.getByTestId('wizard-logo-upload-input')).toBeAttached();
    await expect(page.getByTestId('wizard-create-team-btn')).toBeVisible();
    await expect(page.getByTestId('wizard-step1-next-btn')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): ?program=xc launches cleanly in XC-Only mode with zero header clutter and zero horizontal overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=coach&program=xc');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    // Main XC coach view stays completely free of Program Mode / Expand to Track controls
    await expect(page.getByTestId('demo-program-mode-switcher')).toHaveCount(0);
    await expect(page.getByTestId('header-expand-to-track-btn')).toHaveCount(0);

    const homeOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(homeOverflow.scrollW).toBeLessThanOrEqual(homeOverflow.clientW + 2);

    await page.getByTestId('mobile-dock-coach-team_plan').click();
    await expect(page.getByTestId('xc-race-buckets-board')).toBeVisible({ timeout: 10000 });
    const meetsOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(meetsOverflow.scrollW).toBeLessThanOrEqual(meetsOverflow.clientW + 2);

    // Controls live cleanly in Coach Desk via Account sheet on mobile too
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('mobile-sheet-coach-desk').click();
    await expect(page.getByTestId('desk-expand-to-track-btn')).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });
});
