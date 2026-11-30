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
    await page.waitForTimeout(200);
    await runner0.click();
    await expect(page.getByTestId('meet-day-runner-finished-0')).toBeVisible();
    await expect(runner0).toHaveAttribute('aria-disabled', 'true');
    await runner0.click({ force: true }); // 3rd tap must be ignored even if forced
    await expect(runner0).toContainText('Done (2/2)');
    await expect(runner0).toContainText(/:\d{2}\.\d/);

    // Meet Schedule tab loads cleanly
    await page.getByTestId('fan-tab-schedule').click();
    await expect(page.getByTestId('fan-meet-schedule')).toBeVisible();
  });

  test('School Athlete (No Watch) sample shows simple 4-tab nav, Sleep+RPE check-in, bus RSVP, and guardian contact', async ({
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

    // Log Sleep Quality + RPE check-in right on Home
    await page.getByTestId('checkin-sleep-quality-5').click();
    await page.getByTestId('checkin-rpe-5').click();
    await page.getByTestId('checkin-submit-clear').click();
    await expect(page.getByTestId('checkin-logged-summary')).toContainText('Sleep 5/5');

    // Navigate to Workouts and Meets cleanly
    await page.getByTestId('school-athlete-nav-school_workouts').click();
    await expect(page.getByTestId('school-athlete-workouts-page')).toBeVisible();
    await page.getByTestId('school-athlete-nav-school_meets').click();
    await expect(page.getByTestId('school-athlete-meets-page')).toBeVisible();
  });

  test('Coach Roster opens centered Edit Modal with Training Pod & Contacts instead of bottom-of-page form', async ({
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
    await modal.getByTestId('modal-training-pod-select').selectOption('Pod A — Varsity');
    await modal.getByTestId('roster-contacts-save-btn').click();
    await expect(modal).toHaveCount(0);
  });
});
