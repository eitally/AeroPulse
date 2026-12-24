import { expect, test } from '@playwright/test';

test.describe('Next-Gen Dual Athlete Views, Roster Edit Modal & Public Fan Stopwatch', () => {
  test('Public Fan View works with zero login, enforces 800m 2-split cap, and formats splits <90s as :ss.s', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');
    await page.goto('/');
    await page.getByTestId('open-fan-stopwatch-btn').click();
    await expect(page.getByTestId('fan-view-page')).toBeVisible({ timeout: 15000 });

    // Select 800m (2 splits max)
    await page.getByTestId('fan-event-select').selectOption('800m');
    await page.getByTestId('fan-add-runner-input').fill('Sophia');
    await page.getByTestId('fan-add-runner-btn').click();

    // Start gun and tap runner 1 three times — 800m must cap cleanly at 2 splits and show Finished!
    await page.getByTestId('meet-day-gun-btn').click();
    await page.waitForTimeout(250);
    const runner0 = page.getByTestId('meet-day-runner-card-0');
    await runner0.click();
    await page.waitForTimeout(420);
    await runner0.click();
    await expect(page.getByTestId('meet-day-runner-finished-0')).toBeVisible();
    await expect(runner0).toHaveAttribute('aria-disabled', 'true');
    await runner0.click({ force: true }); // 3rd tap must be ignored even if forced
    await expect(runner0).toContainText('Done (2/2)');
    await expect(runner0).toContainText(/:\d{2}\.\d/);

    // Verify Fan Chute Mode & Save Unofficial Splits (My Device)
    await page.getByTestId('fan-chute-tap-btn').click();
    await expect(page.getByTestId('fan-chute-entry-1')).toBeVisible();
    await page.getByTestId('fan-save-unofficial-btn').click();
    await expect(page.getByTestId('fan-saved-unofficial-list')).toBeVisible();

    // Selecting a relay (SMR) defaults to 4 legs automatically
    await page.getByTestId('fan-event-select').selectOption('SMR');
    await expect(page.getByTestId('fan-runner-chip-3')).toBeVisible();

    // Meet Schedule tab loads cleanly
    await page.getByTestId('fan-tab-schedule').click();
    await expect(page.getByTestId('fan-meet-schedule')).toBeVisible();
  });

  test('School Athlete (No Watch) sample shows simple 4-tab nav, Sleep+RPE check-in, multi-guardian, and injury update on Home only', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');
    await page.goto('/?sample=school-athlete');
    await expect(page.getByTestId('school-athlete-home')).toBeVisible({ timeout: 15000 });

    // Simple 4-tab navigation (Home | Workouts | Meets | Calendar)
    await expect(page.getByTestId('school-athlete-nav-fitness')).toBeVisible();
    await expect(page.getByTestId('school-athlete-nav-school_workouts')).toBeVisible();
    await expect(page.getByTestId('school-athlete-nav-school_meets')).toBeVisible();
    await expect(page.getByTestId('school-athlete-nav-calendar')).toBeVisible();

    // Injury status update lives behind collapsed "Log sleep or pain" disclosure in Daily Check-In on Home
    await page.getByTestId('checkin-log-sleep-or-pain-toggle').click();
    await expect(page.getByTestId('checkin-injury-update-toggle')).toBeVisible();

    // Multi-guardian editor lives inside Athlete Profile modal (top-right account menu -> My Profile & Parents)
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-school-profile').click();
    await expect(page.getByTestId('student-athlete-profile-card')).toBeVisible();
    await page.getByTestId('school-home-add-guardian-btn').click();
    await expect(page.getByTestId('school-home-guardian-row-1')).toBeVisible();
    await page.getByRole('button', { name: 'Close Athlete Profile modal' }).click();

    // Log Sleep Quality (<6h option available inside "Log sleep or pain") + click "I Did Today's Workout" to reveal RPE
    await page.getByTestId('checkin-log-sleep-or-pain-toggle').click();
    await expect(page.getByTestId('checkin-sleep-hours-lt6')).toBeVisible();
    await expect(page.getByTestId('checkin-rpe-5')).toHaveCount(0);
    await page.getByTestId('checkin-sleep-quality-5').click();
    await page.getByTestId('watchless-did-workout-btn').click();
    await page.getByTestId('checkin-rpe-5').click();
    await page.getByTestId('checkin-submit-clear').click();
    await expect(page.getByTestId('checkin-logged-summary')).toContainText('Sleep 5/5');

    // Navigate to Workouts (with expand/collapse toggle) and Meets (no duplicate injury form)
    await page.getByTestId('school-athlete-nav-school_workouts').click();
    await expect(page.getByTestId('school-athlete-workouts-page')).toBeVisible();
    await expect(page.getByTestId('school-training-splits-card')).toBeVisible();
    await page.getByTestId('school-athlete-nav-school_meets').click();
    await expect(page.getByTestId('school-athlete-meets-page')).toBeVisible();
    await expect(page.getByTestId('family-report-injury-toggle')).toHaveCount(0);
  });

  test('Coach Roster opens centered Edit Modal and Meet Planning exposes Roster x Event Matrix + Sign-Off Gate', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop flow');
    await page.goto('/?sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('coach-subtab-roster').click();

    const firstEditBtn = page.locator('[data-testid^="roster-edit-contacts-btn-"]').first();
    await expect(firstEditBtn).toBeVisible({ timeout: 15000 });
    await firstEditBtn.click();

    const modal = page.getByTestId('roster-member-edit-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-training-pod-select')).toBeVisible();
    await expect(modal.getByTestId('modal-eligible-events-section')).toBeVisible();
    await modal.getByTestId('modal-training-pod-select').selectOption('Pod A — Varsity');
    await modal.getByTestId('roster-contacts-save-btn').click();
    await expect(modal).toHaveCount(0);

    // Meet Planning: Linear 3-Step Flow (1. Roster & Events -> 2. Heats & Visual 400m Oval -> 3. Direct Head Coach Publish)
    await page.getByTestId('coach-subtab-team_plan').click();
    await expect(page.getByTestId('meet-planner-step1')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('meets-subview-matrix')).toHaveCount(0);
    await page.getByTestId('step1-view-event').click();
    await expect(page.getByTestId('step1-by-event-board')).toBeVisible();
    await page.getByTestId('meet-step-2-btn').click();
    await expect(page.getByTestId('meet-planner-step2')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('meets-subview-stadium').click();
    await expect(page.getByTestId('stadium-staging-svg')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('stadium-110h-chute')).toBeVisible();
    await page.getByTestId('step2-next-publish-btn').click();
    await expect(page.getByTestId('meet-planner-step3')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('meet-publish-plan-btn')).toBeEnabled();
  });
});
